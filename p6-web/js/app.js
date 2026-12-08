/* P6 Web – application: state, persistence, table, details panel, commands, menus. */
(function (g) {
  'use strict';
  const P6 = g.P6;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = P6.esc;
  const t = (k, ...a) => P6.t(k, ...a);

  const OLD_ZOOMS = [60, 36, 20, 12, 6, 3, 1.6, 0.8, 0.4];
  const ZOOMS = (() => { const z = []; for (let v = 60; v >= 0.05; v *= 0.8) z.push(+v.toPrecision(3)); return z; })(); // fine steps so zooming out does not jump between header units
  const nearZ = (px) => ZOOMS.reduce((b, v, i) => (Math.abs(Math.log(v / px)) < Math.abs(Math.log(ZOOMS[b] / px)) ? i : b), 0);
  const ALL_COLS = P6.ALL_COLS;
  const DEF_COLS = ['code', 'name', 'dur', 'es', 'ef', 'tf'];
  const TYPES = ['TT_Task', 'TT_Mile', 'TT_FinMile', 'TT_LOE'];
  const DTYPES = ['DT_FixedDUR2', 'DT_FixedQty', 'DT_FixedQty2', 'DT_FixedDrtn'];
  const CSTRS = ['', 'SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO', 'ALAP'];

  const S = (g.App = {
    p: null, sel: new Set(), focus: null, anchor: null, cell: null, rows: [], rowIdx: new Map(), ru: new Map(),
    collapsed: new Set(), undo: [], redo: [], dirty: false, minDay: 0, maxDay: 0, tab: 'general',
    cfg: {
      lang: 'ar', theme: 'p6', view: 'both', user: 'USER', detTabs: null, print: { paper: 'A4', orient: 'landscape', margin: 10, what: 'both', header: true, footer: true, fit: true }, portfolio: '', portfolios: {}, layout: 'classic', dock: 'details', layouts: {}, layoutName: '', cols: DEF_COLS.map((k) => ({ k, w: ALL_COLS[k].w })), pxIdx: 3, tableW: 900, detH: 230, detOpen: true,
      show: { base: true, crit: true, rels: true, labels: true, float: false, today: true, spot: false }, group: 'wbs', sort: 'code', sortDir: 1,
      auto: true, filter: { text: '', mode: 'all' }
    }
  });
  const CFG_KEY = 'p6web.cfg';
  function loadCfg() {
    try {
      const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
      if (c) { Object.assign(S.cfg, c); S.cfg.show = Object.assign({ base: true, crit: true, rels: true, labels: true, float: false, today: true, spot: false }, c.show); S.cfg.filter = Object.assign({ text: '', mode: 'all' }, c.filter); }
    } catch (e) { /* ignore */ }
    if (S.cfg.zv !== 2) { S.cfg.pxIdx = nearZ(OLD_ZOOMS[S.cfg.pxIdx] || 12); Object.values(S.cfg.layouts || {}).forEach((l) => { if (l.pxIdx != null) l.pxIdx = nearZ(OLD_ZOOMS[l.pxIdx] || 12); }); S.cfg.zv = 2; }
    if (!S.cfg.cols.every((c) => ALL_COLS[c.k])) S.cfg.cols = DEF_COLS.map((k) => ({ k, w: ALL_COLS[k].w }));
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(S.cfg)); } catch (e) { /* ignore */ } }

  // ================= persistence (IndexedDB) =================
  // several databases: alias 'Default' is the original 'p6web' IndexedDB, others are 'p6web-<alias>'
  S.dbAlias = () => { try { return localStorage.getItem('p6web.db') || 'Default'; } catch (e) { return 'Default'; } };
  S.dbNameOf = (al) => (al === 'Default' ? 'p6web' : 'p6web-' + al);
  S.lastKey = () => (S.dbAlias() === 'Default' ? 'p6web.last' : 'p6web.last.' + S.dbAlias());
  const spanOf = (p) => { let lo = Infinity, hi = -Infinity; for (const tk of p.tasks) { if (tk.es != null && tk.es < lo) lo = tk.es; if (tk.ef != null && tk.ef > hi) hi = tk.ef; } return [p.start != null ? p.start : lo === Infinity ? null : lo, p.finish != null ? p.finish : hi === -Infinity ? null : hi]; };
  S.spanOf = spanOf;
  let _db = null;
  function db() {
    if (_db) return _db;
    _db = new Promise((res, rej) => {
      let rq;
      try { rq = indexedDB.open(API.dbNameOf(API.dbAlias()), 2); } catch (e) { return rej(e); }
      rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' }); if (!d.objectStoreNames.contains('raw')) d.createObjectStore('raw'); if (!d.objectStoreNames.contains('eps')) d.createObjectStore('eps', { keyPath: 'id' }); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return _db;
  }
  const idb = (store, mode, fn) => db().then((d) => new Promise((res, rej) => { const tx = d.transaction(store, mode); const r = fn(tx.objectStore(store)); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }));
  const json = (p) => JSON.stringify(p, (k, v) => (k === 'xer' ? undefined : v));
  let saveTimer = null, rawSaved = null;
  function scheduleSave() {
    S.dirty = true; S.saveState = 'dirty'; updateStatus();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 700);
  }
  // ---- storage drivers: 'local' (this browser's IndexedDB) or a remote driver such as Google Drive (store-remote.js) ----
  const localStore = {
    kind: 'local',
    async list() { try { return (await idb('projects', 'readonly', (st) => st.getAll())) || []; } catch (e) { return []; } },
    async get(id) { const rec = await idb('projects', 'readonly', (st) => st.get(id)); if (!rec) return null; let raw = null; try { raw = (await idb('raw', 'readonly', (st) => st.get(id))) || null; } catch (e) { /* ignore */ } return { rec, raw }; },
    async put(rec, raw) { await idb('projects', 'readwrite', (st) => st.put(rec)); if (raw != null) await idb('raw', 'readwrite', (st) => st.put(raw, rec.id)); return { ok: true }; },
    async del(id) { await idb('projects', 'readwrite', (st) => st.delete(id)); try { await idb('raw', 'readwrite', (st) => st.delete(id)); } catch (e) { /* ignore */ } },
    async epsAll() { try { return (await idb('eps', 'readonly', (st) => st.getAll())) || []; } catch (e) { return []; } },
    async epsPut(n) { await idb('eps', 'readwrite', (st) => st.put(n)); },
    async epsDel(id) { await idb('eps', 'readwrite', (st) => st.delete(id)); }
  };
  S.localStore = localStore; S.localIdb = idb;
  S.dbEntry = () => { try { const l = JSON.parse(localStorage.getItem('p6web.dbs')); const a = S.dbAlias(); return (Array.isArray(l) && l.find((d) => d.alias === a)) || { alias: a, driver: 'local' }; } catch (e) { return { alias: S.dbAlias(), driver: 'local' }; } };
  S.dbLabel = () => S.dbEntry().label || S.dbAlias();
  let _remote = null;
  S.store = () => { const en = S.dbEntry(); if (en.driver && en.driver !== 'local' && S.remoteDriver) { if (!_remote || _remote.entry.url !== en.url || _remote.entry.folder !== en.folder || _remote.entry.alias !== en.alias) _remote = S.remoteDriver(en); return _remote; } return localStore; };
  const rev = new Map(); // project id -> 'updated' stamp we last loaded/saved (detects edits by other people on a shared database)
  async function saveNow() {
    if (!S.p) return;
    S.saveState = 'saving'; S.saving = true; updateStatus();
    try {
      const p = S.p, data = json(p), m = p.meta || {}, wantRaw = p.xer && rawSaved !== p.id;
      const rec = { id: p.id, name: p.name, updated: Date.now(), tasks: p.tasks.length, start: spanOf(p)[0], finish: spanOf(p)[1], dataDate: p.dataDate, eps: m.eps || 'root', code: m.code || '', status: m.status || 'Active', manager: m.manager || '', size: data.length, data };
      let r = await S.store().put(rec, wantRaw ? p.xer : undefined, { expect: rev.get(p.id) });
      if (r && r.conflict) {
        if (!confirm(t('conflict_msg'))) { toast(t('conflict_kept'), true); S.dirty = false; S.saving = false; S.saveState = 'conflict'; updateStatus(); return; }
        r = await S.store().put(rec, wantRaw ? p.xer : undefined, { force: true });
      }
      rev.set(p.id, rec.updated);
      if (wantRaw) rawSaved = p.id;
      localStorage.setItem(API.lastKey(), p.id);
      S.dirty = false; S.savedAt = Date.now(); S.saveState = r && r.offline ? 'offline' : 'saved'; loadRecent();
      if (r && r.offline) toast(t('saved_offline'));
    } catch (e) { S.saveState = 'error'; toast(t('save_fail'), true); }
    S.saving = false;
    updateStatus();
  }
  async function listProjects() { try { return (await S.store().list()) || []; } catch (e) { return []; } }
  async function loadProject(id) {
    const r = await S.store().get(id);
    if (!r || !r.rec) return null;
    const p = JSON.parse(r.rec.data);
    p.xer = r.raw || null; rev.set(id, r.rec.updated);
    rawSaved = p.xer ? id : null;
    return p;
  }
  async function deleteProject(id) { await S.store().del(id); }

  // ================= undo / mutate =================
  const snapshot = () => json(S.p);
  function restore(js) {
    const xer = S.p.xer;
    const p = JSON.parse(js);
    p.xer = xer;
    S.p = p;
  }
  function mutate(label, fn, opt) {
    opt = opt || {};
    const snap = snapshot();
    if (S.cfg.auto && S.p.imported && !opt.noSched) {
      // tell the user how far this engine's dates are from the dates stored in the imported P6 file
      const trial = JSON.parse(snap); P6.schedule(trial);
      const before = new Map(S.p.tasks.map((x) => [x.id, x]));
      let n = 0; for (const x of trial.tasks) { const b = before.get(x.id); if (b && (b.es !== x.es || b.ef !== x.ef)) n++; }
      setTimeout(() => toast(t(n ? 'resched_diff' : 'resched_same', n, S.p.tasks.length), n > 0), 50);
    }
    const r = fn();
    if (typeof r === 'string') { restore(snap); toast(r, true); refresh(); return false; }
    S.undo.push({ label, snap });
    if (S.undo.length > 60) S.undo.shift();
    S.redo = [];
    if (S.cfg.auto && !opt.noSched) { P6.schedule(S.p); S.p.imported = false; }
    scheduleSave();
    refresh(opt.refresh);
    return true;
  }
  function undo() {
    const u = S.undo.pop(); if (!u) return;
    S.redo.push({ label: u.label, snap: snapshot() });
    restore(u.snap); scheduleSave(); fixSel(); refresh({ details: true }); toast(t('undone', u.label));
  }
  function redo() {
    const u = S.redo.pop(); if (!u) return;
    S.undo.push({ label: u.label, snap: snapshot() });
    restore(u.snap); scheduleSave(); fixSel(); refresh({ details: true }); toast(t('redone', u.label));
  }
  function fixSel() {
    const ids = new Set(S.p.tasks.map((x) => 't' + x.id)); S.p.wbs.forEach((w) => ids.add('w' + w.id));
    for (const k of [...S.sel]) if (!ids.has(k)) S.sel.delete(k);
    if (S.focus && !ids.has(S.focus)) S.focus = null;
  }

  // ================= helpers =================
  const taskById = (id) => S.p.tasks.find((x) => x.id === id);
  const wbsById = (id) => S.p.wbs.find((x) => x.id === id);
  const calOf = (task) => S.p.cals.find((c) => c.id === task.cal) || S.p.cals.find((c) => c.id === S.p.defCal) || S.p.cals[0];
  const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  const fmtD = (d) => P6.fmtDate(d);
  const fmtN = (n) => (n == null || !isFinite(n) ? '' : (Math.round(n * 100) / 100).toString());
  const selTasks = () => [...S.sel].filter((k) => k[0] === 't').map((k) => taskById(+k.slice(1))).filter(Boolean);
  const selWbs = () => [...S.sel].filter((k) => k[0] === 'w').map((k) => wbsById(+k.slice(1))).filter(Boolean);
  const wbsOfRow = (r) => (r ? (r.kind === 't' ? r.t.wbs : r.kind === 'w' ? r.id : null) : null);
  const focusRow = () => (S.focus ? S.rows[S.rowIdx.get(S.focus)] : null);
  const focusTask = () => { const r = focusRow(); return r && r.kind === 't' ? r.t : null; };
  function toast(msg, err) {
    const d = document.createElement('div');
    d.className = 'toast' + (err ? ' err' : '');
    d.textContent = msg;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), err ? 4500 : 2600);
  }
  function download(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ================= view model =================
  function matchesFilter(tk) {
    const f = S.cfg.filter;
    if (!P6.filterMatch(tk, S.cfg, S.p)) return false;
    if (f.mode === 'critical' && !tk.crit) return false;
    if (f.mode === 'IP' && tk.status !== 'IP') return false;
    if (f.mode === 'NS' && tk.status !== 'NS') return false;
    if (f.mode === 'C' && tk.status !== 'C') return false;
    if (f.mode === 'late' && !(tk.status !== 'C' && tk.bf != null && tk.ef != null && tk.ef > tk.bf)) return false;
    if (f.mode === 'neg' && !(tk.tf != null && tk.tf < 0)) return false;
    if (f.mode === 'custom' && f.custom && f.custom.conds && f.custom.conds.length) {
      const test = (c) => {
        let v = c.f === 'wbs' ? ((wbsById(tk.wbs) || {}).code || '') : c.f === 'es' ? tk.es : c.f === 'ef' ? tk.ef : tk[c.f];
        let w = c.v;
        if (c.f === 'es' || c.f === 'ef') w = P6.parseDate(c.v);
        else if (['dur', 'rem', 'pct', 'tf', 'ff'].includes(c.f)) w = parseFloat(c.v);
        if (typeof v === 'string' || typeof w === 'string') { v = String(v == null ? '' : v).toLowerCase(); w = String(w == null ? '' : w).toLowerCase(); }
        if (v == null || w == null || (typeof w === 'number' && isNaN(w))) return false;
        switch (c.op) { case 'has': return String(v).includes(String(w)); case 'eq': return v == w; case 'ne': return v != w; case 'gt': return v > w; case 'lt': return v < w; case 'ge': return v >= w; case 'le': return v <= w; default: return true; }
      };
      const r = f.custom.join === 'or' ? f.custom.conds.some(test) : f.custom.conds.every(test);
      if (!r) return false;
    }
    if (f.byRes && App.usageSel && App.usageSel() != null && !S.p.asg.some((x) => x.task === tk.id && x.rsrc === App.usageSel())) return false;
    if (f.text) { const q = f.text.toLowerCase(); if (!(tk.code.toLowerCase().includes(q) || tk.name.toLowerCase().includes(q))) return false; }
    return true;
  }
  function sortVal(tk, k) {
    switch (k) {
      case 'code': return tk.code; case 'name': return tk.name; case 'es': return tk.es; case 'ef': return tk.ef;
      case 'tf': return tk.tf == null ? 1e9 : tk.tf; case 'dur': return tk.dur; case 'pct': return tk.pct; default: { if (ALL_COLS[k]) { const v = P6.colSortVal(k, tk, S.ctx); return v == null ? 1e12 : v; } return tk.seq; }
    }
  }
  function buildView() {
    const p = S.p;
    S.ru = P6.rollup(p);
    P6.rebuildDynCols(p);
    if (S.cfg.cols.some((c) => c.k === 'fp' || c.k === 'fpo')) P6.floatPaths(p, p.floatPathMax || 10);
    S.ctx = P6.makeCtx(p, S.ru);
    const filtering = !!(S.cfg.filter.text || S.cfg.filter.mode !== 'all' || (S.cfg.fsel && S.cfg.fsel.length));
    const sorts = P6.normSorts(S.cfg);
    const cmp = (a, b) => {
      for (const s of sorts) {
        const va = sortVal(a, s.k), vb = sortVal(b, s.k);
        const c = typeof va === 'string' || typeof vb === 'string' ? nat(va, vb) : (va == null ? 1e12 : va) - (vb == null ? 1e12 : vb);
        if (c) return c * s.dir;
      }
      return nat(a.code, b.code);
    };
    const G = P6.normGrp(S.cfg);
    const rows = P6.buildRows(p, G, S, { cmp, matches: matchesFilter, filtering, nat });
    S.depth = Math.max(1, ...rows.map((r) => r.level));
    S.spot = new Set();
    if (S.cfg.show.spot) for (const tk of p.tasks) if (tk.status !== 'C' && tk.es != null && tk.es <= p.dataDate + 14 && tk.ef >= p.dataDate) S.spot.add(tk.id);
    S.rows = rows;
    S.rowIdx = new Map(rows.map((r, i) => [r.kind + r.id, i]));
    // timeline
    let mn = Infinity, mx = -Infinity;
    for (const tk of p.tasks) {
      for (const d of [tk.es, tk.bs, tk.as]) if (d != null && d < mn) mn = d;
      for (const d of [tk.ef, tk.bf, tk.af, tk.lf]) if (d != null && d > mx) mx = d;
    }
    if (!isFinite(mn)) { mn = p.planStart; mx = mn + 90; }
    mn = Math.min(mn, p.planStart, p.dataDate == null ? mn : p.dataDate);
    mx = Math.max(mx, p.dataDate == null ? mx : p.dataDate);
    S.minDay = mn - 21 - ((mn - 21 + 4) % 7 + 7) % 7 - 0;
    S.maxDay = mx + 90;
  }

  // ================= cell model =================
  const statusLabel = (s) => t('st_' + s);
  const treeKey = () => (S.cfg.cols[0] || {}).k;
  const wbsField = (k) => (k === treeKey() ? 'name' : 'code');
  function cellOf(k, row) {
    const r = ALL_COLS[k] || {};
    const out = { text: '', cls: r.r ? 'r' : '', ro: !r.ed };
    if (row.kind !== 't') {
      const ru = S.ru.get(row.ak || row.id) || {};
      if (S.cfg.grp && S.cfg.grp.totals === false && k !== 'code' && k !== 'name' && k !== treeKey()) return out;
      out.ro = true;
      switch (k) {
        case 'code': out.text = treeKey() === 'code' ? row.w.name : row.w.code; out.ro = false; break;
        case 'name': out.text = treeKey() === 'name' ? row.w.name : ''; out.ro = treeKey() !== 'name'; break;
        case 'dur': out.text = ru.dur ? fmtN(ru.dur) : ''; break;
        case 'pct': out.text = ru.dur ? ru.pct + '%' : ''; break;
        case 'es': out.text = fmtD(ru.es); break; case 'ef': out.text = fmtD(ru.ef); break;
        case 'as': out.text = isFinite(ru.as) ? fmtD(ru.as) : ''; break;
        case 'af': out.text = ru.allC && isFinite(ru.af) ? fmtD(ru.af) : ''; break;
        case 'bs': out.text = fmtD(ru.bs); break; case 'bf': out.text = fmtD(ru.bf); break;
        case 'tf': out.text = ru.tf == null ? '' : fmtN(ru.tf); if (ru.tf != null && ru.tf < 0) out.cls += ' neg'; break;
        case 'vs': if (ru.bs != null && ru.es != null) out.text = fmtN(ru.es - ru.bs); break;
        case 'vf': if (ru.bf != null && ru.ef != null) { out.text = fmtN(ru.ef - ru.bf); if (ru.ef > ru.bf) out.cls += ' neg'; } break;
        default: { const rc = P6.regCell(k, row, S.ctx); if (rc) { out.text = rc.text; out.cls = rc.cls; } break; }
      }
      return out;
    }
    const tk = row.t;
    switch (k) {
      case 'code': out.text = tk.code; break;
      case 'name': out.text = tk.name; break;
      case 'type': out.text = t('type_' + tk.type); break;
      case 'wbs': out.text = (wbsById(tk.wbs) || {}).code || ''; break;
      case 'status': out.text = statusLabel(tk.status); out.cls += ' st-' + tk.status; break;
      case 'dur': out.text = fmtN(tk.dur); break;
      case 'rem': out.text = tk.status === 'C' ? '0' : fmtN(tk.rem); break;
      case 'pct': out.text = tk.pct + '%'; break;
      case 'es': out.text = fmtD(tk.es); break; case 'ef': out.text = fmtD(tk.ef); break;
      case 'as': out.text = fmtD(tk.as); break; case 'af': out.text = fmtD(tk.af); break;
      case 'ls': out.text = tk.status === 'C' ? '' : fmtD(tk.ls); break; case 'lf': out.text = tk.status === 'C' ? '' : fmtD(tk.lf); break;
      case 'tf': out.text = tk.tf == null ? '' : fmtN(tk.tf); if (tk.tf != null && tk.tf < 0) out.cls += ' neg'; else if (tk.crit) out.cls += ' crit'; break;
      case 'ff': out.text = tk.ff == null ? '' : fmtN(tk.ff); break;
      case 'pred': out.text = P6.relText(S.p, tk); break;
      case 'succ': out.text = S.p.rels.filter((x) => x.p === tk.id).map((x) => { const b = taskById(x.s); return b ? b.code + (x.type !== 'FS' || x.lag ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' : '') + x.lag : '') : ''; }).filter(Boolean).join(', '); break;
      case 'cal': out.text = (calOf(tk) || {}).name || ''; break;
      case 'cstr': out.text = tk.ct ? t('cs_' + tk.ct) : ''; break;
      case 'cdate': out.text = tk.ct ? fmtD(tk.cd) : ''; if (!tk.ct) out.ro = true; break;
      case 'bs': out.text = fmtD(tk.bs); break; case 'bf': out.text = fmtD(tk.bf); break;
      case 'vs': if (tk.bs != null && tk.es != null) out.text = fmtN(tk.es - tk.bs); if (tk.es > tk.bs) out.cls += ' neg'; break;
      case 'vf': if (tk.bf != null && tk.ef != null) out.text = fmtN(tk.ef - tk.bf); if (tk.ef > tk.bf) out.cls += ' neg'; break;
      case 'res': out.text = S.p.asg.filter((a) => a.task === tk.id).map((a) => (S.p.rsrc.find((r) => r.id === a.rsrc) || {}).name).filter(Boolean).join(', '); break;
      default: { const rc = P6.regCell(k, row, S.ctx); if (rc) { out.text = rc.text; out.cls = rc.cls; } break; }
    }
    // P6: a start milestone shows only its start side, a finish milestone only its finish side
    if (P6.isMile(tk) && (tk.type === 'TT_FinMile' ? ['es', 'as', 'bs', 'ls'] : ['ef', 'af', 'bf', 'lf']).includes(k)) { out.text = ''; out.ro = true; }
    return out;
  }
  function selectOpts(k, row) {
    if (k === 'type') return TYPES.map((x) => [x, t('type_' + x)]);
    if (k === 'status') return ['NS', 'IP', 'C'].map((x) => [x, statusLabel(x)]);
    if (k === 'cal') return S.p.cals.map((c) => [String(c.id), c.name]);
    if (k === 'cstr') return CSTRS.map((x) => [x, x ? t('cs_' + x) : '—']);
    if (k === 'wbs') return S.p.wbs.map((w) => [String(w.id), w.code + ' – ' + w.name]);
    if (k === 'dtype') return DTYPES.map((x) => [x, t('dt_' + x)]);
    if (k === 'pctType') return [['dur', t('pt_dur')], ['phys', t('pt_phys')], ['units', t('pt_units')]];
    if (k === 'rev') return [['0', t('no')], ['1', t('yes')]];
    if (/^ac:/.test(k)) return [['', '—'], ...S.p.codeVals.filter((v) => v.type === +k.slice(3)).map((v) => [String(v.id), v.short + (v.name ? ' – ' + v.name : '')])];
    return [];
  }
  function rawValue(k, row) {
    if (row.kind === 'w') return row.w[wbsField(k)];
    const tk = row.t;
    switch (k) {
      case 'dur': return fmtN(tk.dur); case 'rem': return fmtN(tk.status === 'C' ? 0 : tk.rem); case 'pct': return String(tk.pct);
      case 'es': return fmtD(tk.es); case 'ef': return fmtD(tk.ef); case 'as': return fmtD(tk.as); case 'af': return fmtD(tk.af); case 'cdate': return fmtD(tk.cd);
      case 'dtype': return tk.dtype || 'DT_FixedDUR2'; case 'pctType': return tk.pctType; case 'rev': return tk.rev ? '1' : '0'; case 'phys': return String(tk.pctType === 'phys' ? tk.pct : tk.phys || 0);
      case 'notes': return tk.notes || ''; case 'feedback': return tk.feedback || ''; case 'bc_E': return String(tk.exp || 0);
      case 'type': return tk.type; case 'status': return tk.status; case 'cal': return String(tk.cal); case 'cstr': return tk.ct || ''; case 'wbs': return String(tk.wbs);
      default: {
        if (/^ac:/.test(k)) return String((tk.codes || {})[k.slice(3)] || '');
        if (/^udf:/.test(k)) { const v = (tk.udf || {})[k.slice(4)]; const u = S.p.udfs.find((x) => x.id === +k.slice(4)); return v == null ? '' : u && u.ty === 'date' ? fmtD(v) : String(v); }
        return cellOf(k, row).text;
      }
    }
  }

  // ================= field editing =================
  function setStatus(tk, st) {
    const DD = S.p.dataDate;
    if (st === 'NS') { tk.status = 'NS'; tk.as = null; tk.af = null; tk.rem = tk.dur; tk.pct = 0; }
    else if (st === 'IP') {
      if (tk.status === 'C' || tk.status === 'NS') tk.rem = tk.rem > 0 && tk.rem <= tk.dur && tk.status !== 'C' ? tk.rem : tk.dur;
      tk.status = 'IP'; tk.af = null;
      if (tk.as == null) tk.as = tk.es != null && tk.es <= DD ? tk.es : DD;
    } else {
      tk.status = 'C';
      if (tk.as == null) tk.as = tk.es != null && tk.es <= DD ? tk.es : DD;
      if (tk.af == null) tk.af = tk.ef != null && tk.ef <= DD && tk.ef >= tk.as ? tk.ef : Math.max(DD, tk.as);
      tk.rem = 0; tk.pct = 100;
    }
  }
  function setPct(tk, v) {
    v = Math.max(0, Math.min(100, v));
    if (v >= 100) return setStatus(tk, 'C');
    if (v <= 0 && tk.pctType === 'dur') return setStatus(tk, 'NS');
    if (tk.status !== 'IP') setStatus(tk, 'IP');
    tk.pct = v; if (tk.pctType === 'phys') tk.phys = v;
    if (tk.pctType === 'dur') tk.rem = Math.round(tk.dur * (1 - v / 100) * 100) / 100;
  }
  // returns error text or undefined
  function applyField(tk, k, raw) {
    const num = () => { const v = parseFloat(String(raw).replace(',', '.')); return isFinite(v) ? v : NaN; };
    const date = () => { const s = String(raw).trim(); if (!s) return null; const d = P6.parseDate(s); return d == null ? undefined : d; };
    switch (k) {
      case 'code': {
        const c = String(raw).trim();
        if (!c) return t('err_code_empty');
        if (S.p.tasks.some((x) => x !== tk && x.code.toLowerCase() === c.toLowerCase())) return t('err_code_dup', c);
        tk.code = c; return;
      }
      case 'name': tk.name = String(raw); return;
      case 'type': {
        tk.type = raw;
        if (P6.isMile(tk)) { tk.dur = 0; tk.rem = 0; } else if (tk.dur === 0) { tk.dur = 1; tk.rem = tk.status === 'C' ? 0 : 1; }
        return;
      }
      case 'wbs': tk.wbs = +raw; return;
      case 'cal': tk.cal = isNaN(+raw) ? raw : +raw; return;
      case 'status': setStatus(tk, raw); return;
      case 'dur': {
        const v = num(); if (isNaN(v) || v < 0) return t('err_num');
        tk.dur = v; if (tk.status === 'NS') tk.rem = v; else if (tk.status === 'IP') tk.rem = Math.min(tk.rem, v);
        if (v === 0 && !P6.isMile(tk)) tk.type = 'TT_Mile';
        return;
      }
      case 'rem': {
        const v = num(); if (isNaN(v) || v < 0) return t('err_num');
        if (tk.status === 'C') return;
        if (tk.status === 'NS') { tk.dur = v; tk.rem = v; return; }
        tk.rem = v; if (v === 0) setStatus(tk, 'C'); else if (v > tk.dur) tk.dur = v;
        return;
      }
      case 'pct': { const v = num(); if (isNaN(v)) return t('err_num'); setPct(tk, v); return; }
      case 'es': {
        const d = date(); if (d === undefined) return t('err_date');
        if (d == null) { if (tk.status === 'NS') { tk.ct = ''; tk.cd = null; } return; }
        if (tk.status === 'NS') { tk.ct = 'SNET'; tk.cd = d; } else tk.as = d;
        return;
      }
      case 'ef': {
        const d = date(); if (d === undefined) return t('err_date');
        if (d == null) return;
        if (tk.status === 'C') { tk.af = Math.max(d, tk.as == null ? d : tk.as); return; }
        const cal = calOf(tk), st = tk.status === 'IP' ? tk.rs : tk.es;
        if (d < st) return t('err_finish_before');
        const n = Math.max(P6.isMile(tk) ? 0 : 1, P6.durBetween(cal, st, d));
        if (tk.status === 'IP') { tk.rem = n; } else { tk.dur = n; tk.rem = n; }
        return;
      }
      case 'as': {
        const d = date(); if (d === undefined) return t('err_date');
        if (d == null) { setStatus(tk, 'NS'); return; }
        tk.as = d; if (tk.status === 'NS') { setStatus(tk, 'IP'); tk.as = d; }
        if (tk.af != null && tk.af < d) tk.af = d;
        return;
      }
      case 'af': {
        const d = date(); if (d === undefined) return t('err_date');
        if (d == null) { if (tk.status === 'C') { tk.af = null; setStatus(tk, 'IP'); } return; }
        tk.af = d; if (tk.as == null || tk.as > d) tk.as = d;
        tk.status = 'C'; tk.rem = 0; tk.pct = 100;
        return;
      }
      case 'cstr': tk.ct = raw; if (!raw) tk.cd = null; else if (tk.cd == null) tk.cd = tk.es != null ? tk.es : S.p.planStart; return;
      case 'cdate': { const d = date(); if (d === undefined || d == null) return t('err_date'); tk.cd = d; return; }
      case 'dtype': tk.dtype = raw; return;
      case 'pctType': tk.pctType = raw; return;
      case 'rev': tk.rev = raw === '1' || raw === true; return;
      case 'phys': { const v = num(); if (isNaN(v)) return t('err_num'); tk.phys = Math.max(0, Math.min(100, v)); if (tk.pctType === 'phys') setPct(tk, tk.phys); return; }
      case 'notes': tk.notes = String(raw); return;
      case 'feedback': tk.feedback = String(raw); return;
      case 'bc_E': { const v = num(); if (isNaN(v) || v < 0) return t('err_num'); tk.exp = v; return; }
      case 'pred': {
        const { rels, bad } = P6.parsePreds(S.p, raw, tk);
        S.p.rels = S.p.rels.filter((r) => r.s !== tk.id);
        for (const r of rels) {
          if (P6.wouldLoop(S.p, r.p, tk.id)) { bad.push(taskById(r.p).code + ' (loop)'); continue; }
          if (S.p.rels.some((q) => q.p === r.p && q.s === tk.id)) continue;
          S.p.rels.push({ id: P6.nextId(S.p), p: r.p, s: tk.id, type: r.type, lag: r.lag });
        }
        if (bad.length) return t('err_pred', bad.join(', '));
        return;
      }
      default: {
        if (/^ac:/.test(k)) { tk.codes = tk.codes || {}; if (raw === '') delete tk.codes[k.slice(3)]; else tk.codes[k.slice(3)] = +raw; return; }
        if (/^udf:/.test(k)) {
          const u = S.p.udfs.find((x) => x.id === +k.slice(4)); if (!u) return;
          tk.udf = tk.udf || {};
          if (String(raw).trim() === '') { delete tk.udf[u.id]; return; }
          if (u.ty === 'date') { const d = P6.parseDate(raw); if (d == null) return t('err_date'); tk.udf[u.id] = d; }
          else if (u.ty === 'text') tk.udf[u.id] = String(raw);
          else { const v = parseFloat(String(raw).replace(',', '.')); if (isNaN(v)) return t('err_num'); tk.udf[u.id] = v; }
        }
        return;
      }
    }
  }
  function editCell(row, k, raw) {
    if (row.kind === 'w') {
      return mutate(t('edit'), () => { row.w[wbsField(k)] = String(raw); }, { noSched: true });
    }
    const tk = row.t;
    if (k === 'es' && tk.status === 'NS' && String(raw).trim()) toast(t('cstr_set'));
    return mutate(t('edit') + ' ' + t('col_' + k), () => applyField(tk, k, raw));
  }

  // ================= table =================
  let RH = 24;
  const LNW = 44;
  function totalColsW() { return S.cfg.cols.reduce((a, c) => a + c.w, 0) + (S.cfg.lineNo ? LNW : 0); }
  function renderHead() {
    const h = $('#tHead');
    let s = `<div class="hin" style="width:${totalColsW()}px">${S.cfg.lineNo ? `<div class="th r" style="width:${LNW}px">#</div>` : ''}`;
    for (const c of S.cfg.cols) {
      const d = ALL_COLS[c.k];
      const sorted = S.cfg.sort === c.k ? (S.cfg.sortDir > 0 ? ' ▲' : ' ▼') : '';
      const lab = c.title || t('col_' + c.k), al = c.align || (d.r ? 'right' : 'left');
      s += `<div class="th${al === 'right' ? ' r' : al === 'center' ? ' c' : ''}" style="width:${c.w}px" data-k="${c.k}" title="${esc(lab)}">${esc(lab)}${sorted}<i class="rz" data-k="${c.k}"></i></div>`;
    }
    h.innerHTML = s + '</div>';
    $('#tRows').style.width = totalColsW() + 'px';
    syncHScroll();
  }
  function syncHScroll() { const hin = $('#tHead .hin'); if (hin) hin.style.transform = `translateX(${-$('#tBody').scrollLeft}px)`; }
  const SW0 = () => (S.cfg.grp && S.cfg.grp.shrink ? 6 : 12);
  const WCOL = [['#0000ff', '#fff'], ['#66ff66', '#000'], ['#ffff00', '#000'], ['#0000ff', '#fff'], ['#ff0000', '#fff']];
  function renderRows() {
    const body = $('#tBody'), box = $('#tRows');
    const gs = $('#gScroll');
    const top = gs.scrollTop, H = gs.clientHeight || body.clientHeight;
    box.style.height = S.rows.length * RH + 'px';
    const r0 = Math.max(0, Math.floor(top / RH) - 6), r1 = Math.min(S.rows.length - 1, Math.ceil((top + H) / RH) + 6);
    body.scrollTop = top;
    let s = '';
    for (let i = r0; i <= r1; i++) {
      const row = S.rows[i], key = row.kind + row.id;
      const wpal = (S.cfg.grp && S.cfg.grp.wbsColors) || null, gcol = row.kind === 'g' ? row.color : row.kind === 'w' ? (wpal ? wpal[row.level % wpal.length] : WCOL[row.level % WCOL.length][0]) : null;
      const cls = 'tr' + (row.kind !== 't' ? ' wbs wl' + (row.level % WCOL.length) : '') + (row.kind === 't' && S.spot && S.spot.has(row.id) ? ' spot' : '') + (S.sel.has(key) ? ' sel' : '') + (S.focus === key ? ' focus' : '');
      s += `<div class="${cls}" style="top:${i * RH}px;width:${totalColsW()}px${gcol ? ';background:' + gcol + ';color:' + P6.contrast(gcol) : ''}" data-i="${i}" data-key="${key}"${row.kind === 't' ? ' draggable="true"' : ''}>`;
      const tk = treeKey(), G = (S.depth || 1) * SW0();
      let stripes = '';
      const SW = S.cfg.grp && S.cfg.grp.shrink ? 6 : 12;
      for (let L = 0; L < row.level; L++) stripes += `<i class="strp" style="left:${(S.cfg.lineNo ? LNW : 0) + L * SW}px;width:${SW}px;background:${(S.levelColors && S.levelColors[L]) || WCOL[L % WCOL.length][0]}"></i>`;
      s += stripes;
      if (S.cfg.lineNo) s += `<div class="td r ro" style="width:${LNW}px;position:relative;z-index:2;background:#f3f3f3;color:#555">${i + 1}</div>`;
      let mergeNext = false;
      for (let cix = 0; cix < S.cfg.cols.length; cix++) {
        const c = S.cfg.cols[cix];
        if (mergeNext) { mergeNext = false; continue; }
        const ci = cellOf(c.k, row);
        const cur = S.cell && S.cell.key === key && S.cell.k === c.k;
        // band rows (WBS / groups): the title spans the ID and Name columns like P6
        let cw = c.w;
        if (row.kind !== 't' && c.k === tk) { const nx = S.cfg.cols[cix + 1]; if (nx && nx.k === 'name') { cw = c.w + nx.w; mergeNext = true; } }
        let inner;
        if (c.k === tk) {
          const pad = row.kind !== 't' ? row.level * SW0() + 4 : G + 4;
          let lead = '';
          if (row.kind !== 't') lead = `<span class="tw" data-tw="${row.id}">${row.hasKids ? (S.collapsed.has(row.id) ? '+' : '−') : ''}</span><i class="ico wbs"></i>`;
          else lead = `${S.cfg.attach && (row.t.docs || []).length ? '<span class="clip" title="' + esc(t('tab_docs')) + '">📎</span>' : ''}<i class="ico ${P6.isMile(row.t) ? 'mile' : row.t.crit && row.t.status !== 'C' ? 'crit' : row.t.status === 'C' ? 'done' : row.t.status === 'IP' ? 'ip' : 'task'}"></i>`;
          inner = `<span style="padding-inline-start:${pad}px;display:inline-flex;align-items:center;min-width:0;width:100%">${lead}<span style="unicode-bidi:plaintext;overflow:hidden;text-overflow:ellipsis">${esc(ci.text)}</span></span>`;
        } else inner = `<span style="unicode-bidi:plaintext">${esc(ci.text)}</span>`;
        const rc = ci.cls.split(' ').filter((x) => x && x !== 'r' && x !== 'lft' && x !== 'c');
        if (c.align ? c.align === 'right' : ci.cls.split(' ').includes('r')) rc.push('r'); else if (c.align === 'center') rc.push('c'); else if (c.align === 'left') rc.push('lft');
        s += `<div class="td ${rc.join(' ')}${ci.ro ? ' ro' : ''}${cur ? ' cur' : ''}" style="width:${cw}px" data-k="${c.k}">${inner}</div>`;
      }
      s += '</div>';
    }
    box.innerHTML = s;
  }

  // ----- selection
  function selectRow(row, e) {
    const key = row.kind + row.id;
    const i = S.rowIdx.get(key);
    if (e && e.shiftKey && S.anchor != null && S.rowIdx.has(S.anchor)) {
      const a = S.rowIdx.get(S.anchor);
      S.sel = new Set(S.rows.slice(Math.min(a, i), Math.max(a, i) + 1).map((r) => r.kind + r.id));
    } else if (e && (e.ctrlKey || e.metaKey)) {
      if (S.sel.has(key)) S.sel.delete(key); else S.sel.add(key);
      S.anchor = key;
    } else { S.sel = new Set([key]); S.anchor = key; }
    S.focus = key;
    selChanged();
  }
  function updateSelClasses() {
    document.querySelectorAll('#tRows .tr').forEach((tr) => {
      const k = tr.dataset.key;
      tr.classList.toggle('sel', S.sel.has(k)); tr.classList.toggle('focus', S.focus === k);
      tr.querySelectorAll('.td').forEach((td) => td.classList.toggle('cur', !!(S.cell && S.cell.key === k && S.cell.k === td.dataset.k)));
    });
  }
  function selChanged() {
    updateSelClasses();
    pushGantt();
    syncDetails();
    updateStatus(); updateToolbarState();
  }
  function ensureVisible(i) {
    const gs = $('#gScroll');
    const y = i * RH;
    if (y < gs.scrollTop) gs.scrollTop = y;
    else if (y + RH > gs.scrollTop + gs.clientHeight - 16) gs.scrollTop = y + RH - gs.clientHeight + 16;
  }

  // ----- inline editing
  let editing = null;
  function startEdit(key, k, initial) {
    const i = S.rowIdx.get(key); if (i == null) return;
    const row = S.rows[i];
    const col = ALL_COLS[k];
    const ci = cellOf(k, row);
    if (!col || !col.ed || ci.ro) return;
    if (row.kind === 'g') return;
    if (row.kind === 'w' && ((k !== 'code' && k !== 'name') || (k === 'name' && treeKey() !== 'name'))) return;
    if (row.kind === 't' && row.t.status === 'C' && (k === 'rem')) return;
    ensureVisible(i);
    let td = $(`#tRows .tr[data-key="${key}"] .td[data-k="${k}"]`);
    if (!td) { renderRows(); td = $(`#tRows .tr[data-key="${key}"] .td[data-k="${k}"]`); }
    if (!td) return;
    let el;
    if (col.ed === 'sel') {
      el = document.createElement('select');
      for (const [v, l] of selectOpts(k, row)) { const o = document.createElement('option'); o.value = v; o.textContent = l; el.appendChild(o); }
      el.value = rawValue(k, row);
    } else {
      el = document.createElement('input');
      el.type = 'text'; el.value = initial != null ? initial : rawValue(k, row); el.spellcheck = !!S.cfg.spell;
      if (col.ed === 'date') el.placeholder = 'dd-Mon-yy';
    }
    td.innerHTML = ''; td.classList.add('cur'); td.appendChild(el);
    el.focus(); if (el.select && initial == null) el.select();
    let done = false;
    const finish = (commit, move) => {
      if (done) return; done = true; editing = null;
      const val = el.value;
      if (commit && val !== rawValue(k, row)) editCell(row, k, val); else renderRows();
      if (move) moveCell(move.dx, move.dy, true); else $('#tBody').focus({ preventScroll: true });
    };
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      else if (e.key === 'Tab') { e.preventDefault(); finish(true, { dx: e.shiftKey ? -1 : 1, dy: 0 }); }
    });
    el.addEventListener('blur', () => finish(true));
    if (col.ed === 'sel') el.addEventListener('change', () => finish(true));
    editing = { finish };
  }
  function moveCell(dx, dy, edit) {
    const cols = S.cfg.cols;
    let ci = S.cell ? cols.findIndex((c) => c.k === S.cell.k) : 0;
    let ri = S.focus && S.rowIdx.has(S.focus) ? S.rowIdx.get(S.focus) : 0;
    ci = Math.max(0, Math.min(cols.length - 1, ci + dx));
    ri = Math.max(0, Math.min(S.rows.length - 1, ri + dy));
    const row = S.rows[ri]; if (!row) return;
    S.cell = { key: row.kind + row.id, k: cols[ci].k };
    S.sel = new Set([S.cell.key]); S.focus = S.cell.key; S.anchor = S.cell.key;
    ensureVisible(ri);
    selChanged();
    if (edit && dx !== 0) startEdit(S.cell.key, S.cell.k);
  }

  // ----- table events
  function bindTable() {
    const body = $('#tBody');
    body.tabIndex = 0;
    body.addEventListener('mousedown', (e) => {
      const tw = e.target.closest('[data-tw]');
      if (tw) { const raw = tw.dataset.tw, id = /^\d+$/.test(raw) ? +raw : raw; if (S.collapsed.has(id)) S.collapsed.delete(id); else S.collapsed.add(id); refresh(); e.preventDefault(); return; }
      const tr = e.target.closest('.tr'); if (!tr) return;
      if (e.target.closest('input,select')) return;
      const row = S.rows[+tr.dataset.i]; if (!row) return;
      const td = e.target.closest('.td');
      if (td) S.cell = { key: tr.dataset.key, k: td.dataset.k };
      if (e.button === 2 && S.sel.has(tr.dataset.key)) { S.focus = tr.dataset.key; return; }
      selectRow(row, e);
    });
    body.addEventListener('dblclick', (e) => {
      const td = e.target.closest('.td'), tr = e.target.closest('.tr');
      if (!td || !tr || e.target.closest('[data-tw]')) return;
      startEdit(tr.dataset.key, td.dataset.k);
    });
    body.addEventListener('contextmenu', (e) => {
      const tr = e.target.closest('.tr'); if (!tr) return;
      e.preventDefault();
      const row = S.rows[+tr.dataset.i];
      if (!S.sel.has(tr.dataset.key)) selectRow(row, null);
      showCtx(e.clientX, e.clientY);
    });
    body.addEventListener('wheel', (e) => { if (e.ctrlKey) return; const gs = $('#gScroll'); gs.scrollTop += e.deltaY; if (e.deltaX) body.scrollLeft += e.deltaX; e.preventDefault(); }, { passive: false });
    body.addEventListener('scroll', syncHScroll);
    body.addEventListener('keydown', (e) => {
      if (editing) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'ArrowDown') { e.preventDefault(); moveCellOrRow(0, 1, e); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveCellOrRow(0, -1, e); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); moveCell(1, 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); moveCell(-1, 0); }
      else if (e.key === 'F2' || e.key === 'Enter') { e.preventDefault(); if (S.cell) startEdit(S.cell.key, S.cell.k); }
      else if (e.key === 'Delete') { e.preventDefault(); App.del(); }
      else if (e.key === 'Insert') { e.preventDefault(); App.addTask(); }
      else if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); App.copySel(); }
      else if (mod && e.key.toLowerCase() === 'x') { e.preventDefault(); App.cutSel(); }
      else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); App.pasteSel(); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); S.sel = new Set(S.rows.map((r) => r.kind + r.id)); selChanged(); }
      else if (!mod && !e.altKey && e.key.length === 1 && S.cell) { const col = ALL_COLS[S.cell.k]; if (col && col.ed && col.ed !== 'sel') { e.preventDefault(); startEdit(S.cell.key, S.cell.k, e.key); } }
    });
    function moveCellOrRow(dx, dy, e) {
      if (e.shiftKey) {
        const ri = Math.max(0, Math.min(S.rows.length - 1, (S.rowIdx.get(S.focus) || 0) + dy));
        selectRow(S.rows[ri], { shiftKey: true }); ensureVisible(ri); S.cell = { key: S.focus, k: (S.cell || { k: 'name' }).k }; renderRows();
      } else moveCell(dx, dy);
    }
    // header: sort + resize
    const head = $('#tHead');
    head.addEventListener('click', (e) => {
      if (e.target.classList.contains('rz')) return;
      const th = e.target.closest('.th'); if (!th) return;
      const k = th.dataset.k; if (!ALL_COLS[k].sort) return;
      S.cfg.sorts = null; if (S.cfg.sort === k) S.cfg.sortDir *= -1; else { S.cfg.sort = k; S.cfg.sortDir = 1; }
      saveCfg(); refresh();
    });
    head.addEventListener('mousedown', (e) => {
      if (!e.target.classList.contains('rz')) return;
      const k = e.target.dataset.k, col = S.cfg.cols.find((c) => c.k === k), x0 = e.clientX, w0 = col.w;
      const mv = (ev) => { col.w = Math.max(40, w0 + ev.clientX - x0); renderHead(); renderRows(); };
      const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); saveCfg(); };
      window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
      e.preventDefault();
    });
    // drag rows into WBS
    let dragKeys = null;
    body.addEventListener('dragstart', (e) => {
      const tr = e.target.closest('.tr'); if (!tr || !tr.dataset.key.startsWith('t')) return e.preventDefault();
      if (!S.sel.has(tr.dataset.key)) selectRow(S.rows[+tr.dataset.i], null);
      dragKeys = selTasks().map((x) => x.id);
      e.dataTransfer.setData('text/plain', 'p6rows'); e.dataTransfer.effectAllowed = 'move';
    });
    body.addEventListener('dragover', (e) => { if (!dragKeys) return; const tr = e.target.closest('.tr'); if (!tr) return; e.preventDefault(); body.querySelectorAll('.dropt').forEach((x) => x.classList.remove('dropt')); tr.classList.add('dropt'); });
    body.addEventListener('drop', (e) => {
      if (!dragKeys) return;
      const tr = e.target.closest('.tr'); if (!tr) return; e.preventDefault();
      const row = S.rows[+tr.dataset.i]; const w = wbsOfRow(row); if (w == null) return;
      const ids = dragKeys; dragKeys = null;
      mutate(t('move_to_wbs'), () => { S.p.tasks.forEach((x) => { if (ids.includes(x.id)) x.wbs = w; }); }, { noSched: true });
    });
    body.addEventListener('dragend', () => { dragKeys = null; body.querySelectorAll('.dropt').forEach((x) => x.classList.remove('dropt')); });
  }

  // ================= commands =================
  const API = S;
  Object.assign(API, {
    addTask() {
      const fr = focusRow();
      let wbs = (wbsOfRow(fr) != null ? wbsOfRow(fr) : (S.p.wbs.find((w) => w.parent == null) || S.p.wbs[0]).id);
      let id = null;
      mutate(t('add_activity'), () => {
        const tk = P6.newTask(S.p, wbs, { name: t('new_activity'), dur: 5, rem: 5, seq: S.p.tasks.length + 1 });
        tk.seq = Math.max(0, ...S.p.tasks.map((x) => x.seq)) + 1;
        S.p.tasks.push(tk); id = tk.id;
      });
      if (id != null) { S.collapsed.delete(wbs); refresh(); const key = 't' + id; S.sel = new Set([key]); S.focus = key; S.anchor = key; S.cell = { key, k: 'name' }; selChanged(); ensureVisible(S.rowIdx.get(key)); startEdit(key, 'name'); }
    },
    addMilestone() {
      const fr = focusRow(); let wbs = wbsOfRow(fr) != null ? wbsOfRow(fr) : S.p.wbs[0].id; let id;
      mutate(t('add_milestone'), () => { const tk = P6.newTask(S.p, wbs, { name: t('new_milestone'), type: 'TT_Mile', dur: 0, rem: 0 }); tk.seq = Math.max(0, ...S.p.tasks.map((x) => x.seq)) + 1; S.p.tasks.push(tk); id = tk.id; });
      if (id != null) { const key = 't' + id; S.sel = new Set([key]); S.focus = key; selChanged(); startEdit(key, 'name'); }
    },
    addWbs() {
      const fr = focusRow();
      let parent = wbsOfRow(fr) != null ? wbsOfRow(fr) : S.p.wbs[0].id;
      let id;
      mutate(t('add_wbs'), () => {
        const par = wbsById(parent);
        const n = S.p.wbs.filter((w) => w.parent === parent).length + 1;
        id = P6.nextId(S.p);
        S.p.wbs.push({ id, parent, code: (par ? par.code : 'W') + '.' + n, name: t('new_wbs'), seq: Math.max(0, ...S.p.wbs.map((w) => w.seq)) + 1 });
      }, { noSched: true });
      S.collapsed.delete(parent); refresh();
      const key = 'w' + id; S.sel = new Set([key]); S.focus = key; S.cell = { key, k: 'name' }; selChanged(); ensureVisible(S.rowIdx.get(key)); startEdit(key, 'name');
    },
    del() {
      const ts = selTasks(), ws = selWbs();
      if (!ts.length && !ws.length) return;
      const root = S.p.wbs.find((w) => w.parent == null);
      const wsx = ws.filter((w) => w !== root);
      if (ws.includes(root) && !ts.length && !wsx.length) return toast(t('err_root'), true);
      const desc = (id) => { const out = [id]; for (const w of S.p.wbs) if (w.parent === id) out.push(...desc(w.id)); return out; };
      const wids = new Set(wsx.flatMap((w) => desc(w.id)));
      const cascade = S.p.tasks.filter((x) => wids.has(x.wbs) && !ts.includes(x)).length;
      const msg = t('confirm_delete', ts.length + cascade, wsx.length);
      if (!confirm(msg)) return;
      mutate(t('delete'), () => {
        const kill = new Set(ts.map((x) => x.id));
        S.p.tasks.filter((x) => wids.has(x.wbs)).forEach((x) => kill.add(x.id));
        S.p.tasks = S.p.tasks.filter((x) => !kill.has(x.id));
        S.p.rels = S.p.rels.filter((r) => !kill.has(r.p) && !kill.has(r.s));
        S.p.asg = S.p.asg.filter((a) => !kill.has(a.task));
        S.p.wbs = S.p.wbs.filter((w) => !wids.has(w.id));
        S.sel.clear(); S.focus = null;
      });
    },
    duplicate() {
      const ts = selTasks(); if (!ts.length) return;
      mutate(t('duplicate'), () => {
        const map = new Map();
        for (const o of ts) {
          const c = JSON.parse(JSON.stringify(o));
          c.id = P6.nextId(S.p); c.code = P6.autoCode(S.p); c.name = o.name + ' (copy)'; c.seq = Math.max(...S.p.tasks.map((x) => x.seq)) + 1;
          c.status = 'NS'; c.as = null; c.af = null; c.rem = c.dur; c.pct = 0; c.bs = null; c.bf = null;
          S.p.tasks.push(c); map.set(o.id, c);
        }
        for (const r of [...S.p.rels]) {
          const a = map.get(r.p), b = map.get(r.s);
          if (a && b) S.p.rels.push({ id: P6.nextId(S.p), p: a.id, s: b.id, type: r.type, lag: r.lag });
          else if (b && !a) S.p.rels.push({ id: P6.nextId(S.p), p: r.p, s: b.id, type: r.type, lag: r.lag });
        }
        S.sel = new Set([...map.values()].map((x) => 't' + x.id));
      });
    },
    link(type) {
      const ts = selTasks().sort((a, b) => S.rowIdx.get('t' + a.id) - S.rowIdx.get('t' + b.id));
      if (ts.length < 2) return toast(t('err_link_sel'), true);
      let n = 0;
      mutate(t('link'), () => {
        for (let i = 0; i < ts.length - 1; i++) {
          const a = ts[i], b = ts[i + 1];
          if (S.p.rels.some((r) => r.p === a.id && r.s === b.id) || P6.wouldLoop(S.p, a.id, b.id)) continue;
          S.p.rels.push({ id: P6.nextId(S.p), p: a.id, s: b.id, type: type || 'FS', lag: 0 }); n++;
        }
      });
      toast(t('linked', n));
    },
    unlink() {
      const ids = new Set(selTasks().map((x) => x.id));
      if (!ids.size) return;
      mutate(t('unlink'), () => { S.p.rels = S.p.rels.filter((r) => !(ids.has(r.p) && ids.has(r.s)) ); if (ids.size === 1) S.p.rels = S.p.rels.filter((r) => !ids.has(r.s) && !ids.has(r.p) ? true : false); });
    },
    indent() { wbsMove(1); }, outdent() { wbsMove(-1); },
    collapseAll() { S.p.wbs.forEach((w) => { if (w.parent != null) S.collapsed.add(w.id); }); refresh(); },
    expandAll() { S.collapsed.clear(); refresh(); },
    runSchedule() {
      if (S.p.imported) { const trial = JSON.parse(snapshot()); P6.schedule(trial); let n = 0; const m = new Map(S.p.tasks.map((x) => [x.id, x])); for (const x of trial.tasks) { const b = m.get(x.id); if (b && (b.es !== x.es || b.ef !== x.ef)) n++; } if (n) toast(t('resched_diff', n, S.p.tasks.length), true); }
      S.undo.push({ label: t('schedule'), snap: snapshot() }); S.redo = [];
      P6.schedule(S.p); S.p.imported = false; scheduleSave(); refresh(); toast(t('scheduled') + (S.p.loops.length ? ' ⚠ ' + t('loops_found', S.p.loops.join(', ')) : '')); },
    schedule() { if (API.dialogs && API.dialogs.schedule) API.dialogs.schedule(); else API.runSchedule(); },
    doUndo: undo, doRedo: redo
  });
  function wbsMove(dir) {
    const ws = selWbs(); if (!ws.length) return toast(t('err_wbs_only'), true);
    const w = ws[0];
    mutate(dir > 0 ? t('indent') : t('outdent'), () => {
      const sibs = S.p.wbs.filter((x) => x.parent === w.parent).sort((a, b) => a.seq - b.seq);
      if (dir > 0) {
        const i = sibs.indexOf(w); if (i <= 0) return t('err_indent');
        w.parent = sibs[i - 1].id; w.seq = Math.max(0, ...S.p.wbs.map((x) => x.seq)) + 1;
      } else {
        const par = wbsById(w.parent); if (!par || par.parent == null) return t('err_outdent');
        w.parent = par.parent; w.seq = par.seq + 0.5;
      }
    }, { noSched: true });
  }

  // ----- gantt callbacks
  let gantt = null;
  function pushGantt(full) {
    if (!gantt) return;
    const px = ZOOMS[S.cfg.pxIdx];
    const o = { rows: S.rows, ru: S.ru, rowH: RH, px, minDay: S.minDay, maxDay: S.maxDay, sel: S.sel, show: Object.assign({}, S.cfg.show, { pline: S.cfg.pline, labelMode: S.cfg.labelMode || 'name', barSize: S.cfg.barSize || 3 }), p: S.p, rels: true, spot: S.cfg.show.spot ? S.spot : null };
    gantt.set(o);
  }
  function ganttCb() {
    return {
      onSelect(row, e) { selectRow(row, e); S.cell = { key: row.kind + row.id, k: 'name' }; },
      onOpen(row) { selectRow(row, null); App.showDetails(); },
      onCtx(row, e) { if (!e.target.closest('.bargrp') && App.chartMenu) return App.chartMenu(e.clientX, e.clientY); if (!S.sel.has(row.kind + row.id)) selectRow(row, null); showCtx(e.clientX, e.clientY); },
      onMove(tk, dDay) {
        if (tk.status === 'C') return;
        const cal = calOf(tk);
        const target = P6.nextWork(cal, (tk.status === 'IP' ? tk.rs : tk.es) + dDay);
        mutate(t('move'), () => {
          if (tk.status === 'IP') { /* progress override not supported by dragging */ return t('err_ip_move'); }
          tk.ct = 'SNET'; tk.cd = target;
        });
        toast(t('cstr_set'));
      },
      onResize(tk, fin) {
        const cal = calOf(tk);
        const st = tk.status === 'IP' ? tk.rs : tk.es;
        const n = Math.max(1, P6.durBetween(cal, st, fin));
        mutate(t('resize'), () => { if (tk.status === 'IP') tk.rem = n; else { tk.dur = n; tk.rem = n; } });
      },
      onLink(a, b, type) {
        if (S.p.rels.some((r) => r.p === a.id && r.s === b.id)) return toast(t('err_rel_exists'), true);
        if (P6.wouldLoop(S.p, a.id, b.id)) return toast(t('err_loop'), true);
        mutate(t('link'), () => { S.p.rels.push({ id: P6.nextId(S.p), p: a.id, s: b.id, type, lag: 0 }); });
      },
      onTip(id, e) {
        const tk = taskById(id); if (!tk) return;
        const tip = $('#tip');
        const row = (l, v) => v ? `<div><span style="opacity:.7">${esc(l)}:</span> <bdi dir="ltr"><b>${esc(v)}</b></bdi></div>` : '';
        tip.innerHTML = `<div style="font-weight:700;margin-bottom:3px">${esc(tk.code)} · ${esc(tk.name)}</div>` +
          row(t('col_es'), fmtD(tk.es)) + row(t('col_ef'), fmtD(tk.ef)) + row(t('col_dur'), fmtN(tk.dur) + 'd') + row(t('col_pct'), tk.pct + '%') +
          (tk.tf != null ? row(t('col_tf'), fmtN(tk.tf) + 'd') : '') + (tk.bs != null ? row(t('col_bs'), fmtD(tk.bs) + ' → ' + fmtD(tk.bf)) : '') + (tk.crit ? `<div style="color:#fca5a5">● ${esc(t('critical'))}</div>` : '');
        tip.hidden = false;
        const w = tip.offsetWidth, h = tip.offsetHeight;
        tip.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + 'px';
        tip.style.top = Math.min(innerHeight - h - 8, e.clientY + 16) + 'px';
      }
    };
  }

  // ================= context menu =================
  function showCtx(x, y) { App.showCtx(x, y); }

  // ================= details panel =================
  let detSig = '';
  function fld(label, inner, cls) { return `<div class="fld ${cls || ''}"><label>${esc(label)}</label>${inner}</div>`; }
  function inp(f, val, o) {
    o = o || {};
    return `<input data-f="${f}" value="${esc(val == null ? '' : val)}"${o.ro ? ' readonly' : ''}${o.ph ? ` placeholder="${o.ph}"` : ''} dir="auto">`;
  }
  function sel(f, val, opts) { return `<select data-f="${f}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; }
  const DEF_TABS = ['general', 'status', 'res', 'pred', 'succ', 'codes', 'notes', 'steps', 'feedback', 'docs', 'expenses', 'summary', 'rels', 'risks', 'udf', 'discuss'];
  P6.DEF_TABS = DEF_TABS;
  P6.hasTab = (k) => DEF_TABS.includes(k);
  function renderDetails() {
    const el = $('#details');
    const dockFn = { usage: App.renderUsage, network: App.renderNetwork, usagesheet: App.renderUsageSheet, acts2: App.renderActs2 }[S.cfg.dock];
    if (dockFn && S.cfg.detOpen) { el.classList.remove('collapsed'); return dockFn(el); }
    const tabs = (S.cfg.detTabs && S.cfg.detTabs.length ? S.cfg.detTabs : DEF_TABS).filter((k) => P6.hasTab(k));
    if (!tabs.includes(S.tab)) S.tab = tabs[0];
    const fr = focusRow();
    const title = fr ? (fr.kind === 't' ? fr.t.code + ' · ' + fr.t.name : fr.w.code + ' · ' + fr.w.name) : '';
    let head = `<div class="dtabs">${tabs.map((k) => `<button class="dtab${S.tab === k ? ' on' : ''}" data-tab="${k}">${esc(t('tab_' + k))}</button>`).join('')}<span class="dtitle" dir="auto">${esc(title)}</span><button class="ib" data-act="toggle" title="${esc(t('toggle_details'))}"><svg viewBox="0 0 24 24"><path d="${S.cfg.detOpen ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'}"/></svg></button></div>`;
    let body = '<div class="dbody">';
    const tk = fr && fr.kind === 't' ? fr.t : null;
    const strip = tk ? `<div class="dstrip"><span class="spin"><button data-act="prev" title="${esc(t('prev_act'))}">▲</button><button data-act="next" title="${esc(t('next_act'))}">▼</button></span><label>${esc(t('activity'))}</label><input readonly value="${esc(tk.code)}" style="width:130px" dir="auto"><input readonly value="${esc(tk.name)}" style="flex:1" dir="auto"><label>${esc(t('project'))}</label><input readonly value="${esc(S.p.name)}" style="width:220px" dir="auto"></div>` : '';
    if (!fr || fr.kind === 'g') body += `<div class="empty">${esc(t('select_hint'))}</div>`;
    else if (fr.kind === 'w') {
      body += `<div class="grid2">${fld(t('col_code'), inp('w.code', fr.w.code))}${fld(t('col_name'), inp('w.name', fr.w.name), 'w2')}${fld(t('parent_wbs'), sel('w.parent', fr.w.parent == null ? '' : fr.w.parent, [['', '—'], ...S.p.wbs.filter((x) => x.id !== fr.w.id).map((x) => [x.id, x.code + ' – ' + x.name])]))}</div>`;
    } else if (S.tab === 'general') {
      body += `<div class="grid2">
        ${fld(t('col_code'), inp('code', tk.code))}${fld(t('col_name'), inp('name', tk.name), 'w2')}
        ${fld(t('col_type'), sel('type', tk.type, TYPES.map((x) => [x, t('type_' + x)])))}
        ${fld(t('col_wbs'), sel('wbs', tk.wbs, S.p.wbs.map((w) => [w.id, w.code + ' – ' + w.name])))}
        ${fld(t('col_cal'), sel('cal', tk.cal, S.p.cals.map((c) => [c.id, c.name])))}
        ${fld(t('col_dur'), inp('dur', fmtN(tk.dur)))}
        ${fld(t('col_cstr'), sel('cstr', tk.ct || '', CSTRS.map((x) => [x, x ? t('cs_' + x) : '—'])))}
        ${fld(t('col_cdate'), inp('cdate', fmtD(tk.cd), { ph: 'dd-Mon-yy' }))}
        ${fld(t('col_es'), inp('es', fmtD(tk.es)))}${fld(t('col_ef'), inp('ef', fmtD(tk.ef)))}
        ${fld(t('col_ls'), inp('ls', tk.status === 'C' ? '' : fmtD(tk.ls), { ro: 1 }))}${fld(t('col_lf'), inp('lf', tk.status === 'C' ? '' : fmtD(tk.lf), { ro: 1 }))}
        ${fld(t('col_tf'), inp('tf', tk.tf == null ? '' : fmtN(tk.tf) + 'd', { ro: 1 }))}${fld(t('col_ff'), inp('ff', tk.ff == null ? '' : fmtN(tk.ff) + 'd', { ro: 1 }))}
      </div>`;
    } else if (S.tab === 'status') {
      body += `<div class="grid2">
        ${fld(t('col_status'), sel('status', tk.status, ['NS', 'IP', 'C'].map((x) => [x, statusLabel(x)])))}
        ${fld(t('col_as'), inp('as', fmtD(tk.as), { ph: 'dd-Mon-yy' }))}${fld(t('col_af'), inp('af', fmtD(tk.af), { ph: 'dd-Mon-yy' }))}
        ${fld(t('col_pct'), inp('pct', tk.pct))}${fld(t('col_rem'), inp('rem', fmtN(tk.status === 'C' ? 0 : tk.rem)))}
        ${fld(t('pct_type'), sel('pctType', tk.pctType, [['dur', t('pt_dur')], ['phys', t('pt_phys')], ['units', t('pt_units')]]))}
        ${fld(t('col_bs'), inp('bs', fmtD(tk.bs), { ph: 'dd-Mon-yy' }))}${fld(t('col_bf'), inp('bf', fmtD(tk.bf), { ph: 'dd-Mon-yy' }))}
        ${fld(t('col_vs'), inp('vs', tk.bs != null && tk.es != null ? fmtN(tk.es - tk.bs) + 'd' : '', { ro: 1 }))}${fld(t('col_vf'), inp('vf', tk.bf != null && tk.ef != null ? fmtN(tk.ef - tk.bf) + 'd' : '', { ro: 1 }))}
      </div>`;
    } else if (S.tab === 'rels') {
      const preds = S.p.rels.filter((r) => r.s === tk.id), succs = S.p.rels.filter((r) => r.p === tk.id);
      const rs = S.relSel = S.relSel || {}, pid = esc((S.p.meta && S.p.meta.code) || S.p.name);
      const prim = (o) => { const a = S.p.asg.find((q) => q.task === o.id); const r = a && S.p.rsrc.find((x) => x.id === a.rsrc); return r ? r.name : ''; };
      const wcode = (o) => { const w = S.p.wbs.find((x) => x.id === o.wbs); return w ? w.code : ''; };
      const th = (k, w) => `<th style="min-width:${w}px">${esc(k)}</th>`;
      const tbl = (list, isPred, side) => `<div class="rl-btns"><input data-radd="${side}" list="codes" placeholder="+ ${esc(t('add_rel_ph'))}" style="border-color:var(--line);max-width:200px"><button class="btn sm" data-act="rassign" data-side="${side}">${P6.icon('link')} ${esc(t('assign'))}</button><button class="btn sm" data-act="rrem" data-side="${side}">${P6.icon('unlink')} ${esc(t('remove'))}</button><button class="btn sm" data-act="rgoto" data-side="${side}">${P6.icon('today')} GoTo</button></div><div class="rl-grid"><table class="mini wide"><thead><tr>${th('Project ID', 80)}${th('WBS', 80)}${th(t('col_code'), 90)}${th(t('col_name'), 220)}${th(t('rel_type'), 70)}${th(t('lag'), 60)}${th(t('col_status'), 90)}${th(t('col_primname'), 120)}</tr></thead><tbody>${list.map((r) => {
        const o = taskById(isPred ? r.p : r.s); if (!o) return '';
        return `<tr data-rel="${r.id}" data-side="${side}" class="${rs[side] === r.id ? 'on' : ''}"><td dir="ltr">${pid}</td><td dir="ltr">${esc(wcode(o))}</td><td><input data-rf="code" value="${esc(o.code)}" list="codes"></td><td dir="auto" style="color:var(--muted)">${esc(o.name)}</td><td>${sel2('type', r.type, ['FS', 'SS', 'FF', 'SF'])}</td><td><input data-rf="lag" value="${fmtN(r.lag)}"></td><td>${esc(statusLabel(o.status))}</td><td dir="auto">${esc(prim(o))}</td></tr>`;
      }).join('')}</tbody></table></div>`;
      body += `<datalist id="codes">${S.p.tasks.map((x) => `<option value="${esc(x.code)}">${esc(x.name)}</option>`).join('')}</datalist><div class="two rl-two"><div class="rl-panel"><b>${esc(t('predecessors'))}</b>${tbl(preds, true, 'p')}</div><div class="rl-panel"><b>${esc(t('successors'))}</b>${tbl(succs, false, 's')}</div></div>`;
    } else if (S.tab === 'res') {
      const as = S.p.asg.filter((a) => a.task === tk.id), rmap = new Map(S.p.rsrc.map((r) => [r.id, r]));
      const th = (k, w) => `<th style="min-width:${w || 90}px">${esc(t(k))}</th>`;
      body += `<div style="overflow:auto"><table class="mini wide"><thead><tr>${th('res_role', 120)}${th('res_short', 90)}${th('resource', 150)}${th('col_as', 96)}${th('col_af', 96)}${th('bl_planned_units', 120)}${th('col_bu', 100)}${th('units_time', 120)}${th('col_dur', 100)}${th('bl_planned_cost', 130)}${th('col_bc', 100)}${th('col_au', 90)}${th('col_ru', 100)}${th('col_ac', 90)}${th('col_rc', 100)}<th style="width:28px"></th></tr></thead><tbody>${as.map((a) => { const sp = P6.asgSplit(a, tk), r = rmap.get(a.rsrc) || {}, pr = r.price || 0; return `<tr data-asg="${a.id}"><td dir="auto" style="color:var(--muted)">${esc(r.role || '')}</td><td>${esc(r.short || '')}</td><td>${sel2('rsrc', a.rsrc, S.p.rsrc.map((x) => [x.id, x.name]), true)}</td><td><input data-af="as" dir="ltr" value="${esc(fmtD(a.as))}" placeholder="${esc(fmtD(tk.as))}"></td><td><input data-af="af" dir="ltr" value="${esc(fmtD(a.af))}" placeholder="${esc(fmtD(tk.af))}"></td><td><input value="${a.bq != null ? fmtN(a.bq) + 'h' : ''}" readonly></td><td><input data-af="qty" value="${fmtN(a.qty)}"></td><td><input value="${fmtN(a.qty / Math.max(1, tk.dur))}h/d" readonly></td><td><input value="${fmtN(tk.dur)}" readonly></td><td><input value="${a.bq != null ? fmtN(a.bq * pr) : ''}" readonly></td><td><input value="${fmtN(a.qty * pr)}" readonly></td><td><input data-af="act" value="${fmtN(sp.act)}"></td><td><input data-af="rem" value="${fmtN(sp.rem)}"></td><td><input value="${fmtN(sp.act * pr)}" readonly></td><td><input value="${fmtN(sp.rem * pr)}" readonly></td><td><button class="ib" data-adel="${a.id}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td></tr>`; }).join('') || `<tr><td colspan="16" class="empty">${esc(t('no_assignments'))}</td></tr>`}</tbody></table></div>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><select class="inp" id="newAsg">${[['', '— ' + t('resource') + ' —'], ...S.p.rsrc.map((r) => [r.id, r.name])].map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select><button class="btn sm" data-act="addasg">${esc(t('assign'))}</button><button class="btn sm" data-act="newrsrc">${esc(t('new_resource'))}</button></div>`;
    } else if (S.tab === 'codes') {
      body += S.p.codeTypes.length ? `<div class="grid2">${S.p.codeTypes.map((ct) => fld(ct.name + (ct.scope === 'project' ? ' (' + t('scope_project') + ')' : ''), `<select data-cd="${ct.id}"><option value="">—</option>${S.p.codeVals.filter((v) => v.type === ct.id).map((v) => `<option value="${v.id}"${(tk.codes || {})[ct.id] === v.id ? ' selected' : ''}>${esc(v.short + (v.name ? ' – ' + v.name : ''))}</option>`).join('')}</select>`)).join('')}</div>` : `<div class="empty">${esc(t('no_codes'))}<br><button class="btn sm" data-act="codes">${esc(t('act_codes_global'))}…</button></div>`;
    } else if (S.tab === 'udf') {
      body += S.p.udfs.length ? `<div class="grid2">${S.p.udfs.map((u) => fld(u.name, `<input data-uf="${u.id}" dir="auto" value="${esc(u.ty === 'date' ? fmtD((tk.udf || {})[u.id]) : (tk.udf || {})[u.id] == null ? '' : (tk.udf || {})[u.id])}"${u.ty === 'date' ? ' placeholder="dd-Mon-yy"' : ''}>`)).join('')}</div>` : `<div class="empty">${esc(t('no_udf'))}<br><button class="btn sm" data-act="udf">${esc(t('udf_manage'))}…</button></div>`;
    } else if (S.tab === 'steps') {
      const w = tk.steps.reduce((x, s) => x + (+s.wt || 1), 0);
      body += `<table class="mini"><thead><tr><th style="width:40px">✓</th><th>${esc(t('step_name'))}</th><th style="width:90px">${esc(t('weight'))}</th><th style="width:90px">%</th><th style="width:30px"></th></tr></thead><tbody>${tk.steps.map((s) => `<tr data-st="${s.id}"><td><input type="checkbox" data-sf="done"${s.done ? ' checked' : ''}></td><td><input data-sf="name" dir="auto" value="${esc(s.name)}"></td><td><input data-sf="wt" value="${fmtN(s.wt)}"></td><td style="color:var(--muted)">${w ? Math.round(((+s.wt || 1) / w) * 100) : 0}%</td><td><button class="ib" data-stdel="${s.id}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td></tr>`).join('') || `<tr><td colspan="5" class="empty">${esc(t('no_steps'))}</td></tr>`}</tbody></table>
        <div style="margin-top:10px;display:flex;gap:12px;align-items:center"><button class="btn sm" data-act="addstep">+ ${esc(t('add_step'))}</button><span class="hint" style="margin:0">${esc(t('steps_pct'))}: <b>${tk.steps.length ? tk.phys + '%' : '—'}</b> · ${esc(t('steps_hint'))}</span></div>`;
    } else if (S.tab === 'feedback') {
      body += `<div class="fld"><label>${esc(t('col_feedback'))}</label><textarea data-f="feedback" rows="5" dir="auto">${esc(tk.feedback || '')}</textarea></div><label class="chk" style="margin-top:8px"><input type="checkbox" data-f="rev"${tk.rev ? ' checked' : ''}> ${esc(t('col_rev'))}</label>`;
    } else if (P6.detExtra && P6.detExtra[S.tab]) {
      body += P6.detExtra[S.tab](tk);
    }
    body += '</div>';
    el.innerHTML = head + strip + body;
    el.classList.toggle('collapsed', !S.cfg.detOpen);
    detSig = detSignature();
  }
  function sel2(f, val, opts, num) { return `<select data-${num ? 'af' : 'rf'}="${f}">${opts.map((o) => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`; }
  function detailsFocused() { const a = document.activeElement; return a && $('#details').contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName); }
  function detSignature() {
    const fr = focusRow();
    if (!fr || fr.kind === 'g') return 'none|' + S.tab;
    if (fr.kind === 'w') return 'w' + fr.id + '|' + S.p.wbs.length;
    const tk = fr.t;
    return ['t', tk.id, S.tab, S.cfg.detOpen, S.p.rels.filter((r) => r.s === tk.id || r.p === tk.id).map((r) => r.id + r.type + r.lag + r.p + r.s).join(), S.p.asg.filter((a) => a.task === tk.id).length, S.p.rsrc.length, tk.steps.map((s) => s.id + (s.done ? 1 : 0)).join('.'), ['topics', 'docs', 'expenses', 'risks', 'discuss'].map((k) => (tk[k] || []).length).join('.'), S.p.codeTypes.length, S.p.udfs.length, S.p.cals.length, S.p.tasks.length, S.p.wbs.length].join('|');
  }
  function syncDetails() {
    if (S.cfg.dock && S.cfg.dock !== 'details' && S.cfg.detOpen) { if (S.cfg.dock === 'network' || S.cfg.dock === 'acts2' || S.cfg.dock === 'usagesheet') { if (App.redrawDock) App.redrawDock(); } return; }
    const sig = detSignature();
    if (sig !== detSig && !(detailsFocused() && sig.split('|').slice(0, 3).join() === detSig.split('|').slice(0, 3).join() && !/rels|res/.test(S.tab))) return renderDetails();
    if (sig !== detSig) return renderDetails();
    // in-place value refresh
    const fr = focusRow(); if (!fr || fr.kind !== 't') return;
    const tk = fr.t;
    const vals = { code: tk.code, name: tk.name, dur: fmtN(tk.dur), cdate: fmtD(tk.cd), es: fmtD(tk.es), ef: fmtD(tk.ef), ls: tk.status === 'C' ? '' : fmtD(tk.ls), lf: tk.status === 'C' ? '' : fmtD(tk.lf), tf: tk.tf == null ? '' : fmtN(tk.tf) + 'd', ff: tk.ff == null ? '' : fmtN(tk.ff) + 'd', as: fmtD(tk.as), af: fmtD(tk.af), pct: String(tk.pct), rem: fmtN(tk.status === 'C' ? 0 : tk.rem), bs: fmtD(tk.bs), bf: fmtD(tk.bf), vs: tk.bs != null && tk.es != null ? fmtN(tk.es - tk.bs) + 'd' : '', vf: tk.bf != null && tk.ef != null ? fmtN(tk.ef - tk.bf) + 'd' : '', type: tk.type, wbs: String(tk.wbs), cal: String(tk.cal), cstr: tk.ct || '', status: tk.status, pctType: tk.pctType };
    $('#details').querySelectorAll('[data-f]').forEach((e) => { const f = e.dataset.f; if (f in vals && document.activeElement !== e && e.value !== vals[f]) e.value = vals[f]; });
    $('#details .dtitle').textContent = tk.code + ' · ' + tk.name;
  }
  function bindDetails() {
    const el = $('#details');
    el.addEventListener('click', (e) => {
      const rrow = e.target.closest('tr[data-rel]');
      if (rrow && !e.target.closest('button')) { (S.relSel = S.relSel || {})[rrow.dataset.side] = +rrow.dataset.rel; rrow.closest('tbody').querySelectorAll('tr.on').forEach((q) => q.classList.remove('on')); rrow.classList.add('on'); }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'prev' || b.dataset.act === 'next') { const i = S.rowIdx.get(S.focus); let k = i; const d = b.dataset.act === 'next' ? 1 : -1; do { k += d; } while (S.rows[k] && S.rows[k].kind !== 't'); if (S.rows[k]) { selectRow(S.rows[k], null); ensureVisible(k); } return; }
      if (b.dataset.tab) { S.tab = b.dataset.tab; if (!S.cfg.detOpen) S.cfg.detOpen = true; renderDetails(); return; }
      if (b.dataset.act === 'toggle') { S.cfg.detOpen = !S.cfg.detOpen; saveCfg(); layoutDetails(); renderDetails(); return; }
      const tk = focusTask(); if (!tk) return;
      if (b.dataset.act === 'rrem') { const id = (S.relSel || {})[b.dataset.side]; if (id) mutate(t('unlink'), () => { S.p.rels = S.p.rels.filter((r) => r.id !== id); }); else toast(t('rel_select_first'), true); }
      else if (b.dataset.act === 'rgoto') { const id = (S.relSel || {})[b.dataset.side], r = S.p.rels.find((q) => q.id === id), o = r && taskById(b.dataset.side === 'p' ? r.p : r.s); if (o) { if (!S.rowIdx.has('t' + o.id)) toast(t('rel_hidden'), true); else { selectRow(S.rows[S.rowIdx.get('t' + o.id)], null); ensureVisible(S.rowIdx.get('t' + o.id)); } } else toast(t('rel_select_first'), true); }
      else if (b.dataset.act === 'rassign') { const i = el.querySelector(`input[data-radd="${b.dataset.side}"]`); if (i) i.focus(); }
      else if (b.dataset.rdel) { const id = +b.dataset.rdel; mutate(t('unlink'), () => { S.p.rels = S.p.rels.filter((r) => r.id !== id); }); }
      else if (b.dataset.adel) { const id = +b.dataset.adel; mutate(t('delete'), () => { S.p.asg = S.p.asg.filter((a) => a.id !== id); }, { noSched: true }); }
      else if (b.dataset.act === 'addasg') { const v = +$('#newAsg').value; if (v) mutate(t('assign'), () => { S.p.asg.push({ id: P6.nextId(S.p), task: tk.id, rsrc: v, qty: 8 }); }, { noSched: true }); }
      else if (b.dataset.act === 'codes') App.dialogs.codes('acg');
      else if (b.dataset.act === 'udf') App.dialogs.udf();
      else if (b.dataset.act === 'addstep') mutate(t('add_step'), () => { tk.steps.push({ id: P6.nextId(S.p), name: t('new_step'), wt: 1, done: false }); });
      else if (b.dataset.stdel) { const id = +b.dataset.stdel; mutate(t('delete'), () => { tk.steps = tk.steps.filter((s) => s.id !== id); }); }
      else if (b.dataset.act === 'newrsrc') { const n = prompt(t('resource_name')); if (n) mutate(t('new_resource'), () => { S.p.rsrc.push({ id: P6.nextId(S.p), name: n, short: n.slice(0, 8), type: 'RT_Labor' }); }, { noSched: true }); }
    });
    el.addEventListener('contextmenu', (e) => { if (e.target.closest('.dtabs')) { e.preventDefault(); App.popMenu([{ l: t('customize_details') + '…', i: 'details', fn: () => App.dialogs.detTabs() }, { l: t('default'), fn: () => { S.cfg.detTabs = null; saveCfg(); renderDetails(); } }], e.clientX, e.clientY); } });
    el.addEventListener('change', (e) => {
      const x = e.target;
      const fr = focusRow(); if (!fr || fr.kind === 'g') return;
      if (fr.kind === 'w') {
        const f = x.dataset.f;
        mutate(t('edit'), () => { if (f === 'w.code') fr.w.code = x.value; else if (f === 'w.name') fr.w.name = x.value; else if (f === 'w.parent') { const np = x.value === '' ? null : +x.value; const desc = (id) => [id, ...S.p.wbs.filter((q) => q.parent === id).flatMap((q) => desc(q.id))]; if (np != null && desc(fr.w.id).includes(np)) return t('err_loop'); fr.w.parent = np; } }, { noSched: true });
        return;
      }
      const tk = fr.t;
      if (x.dataset.cd) return mutate(t('edit'), () => { tk.codes = tk.codes || {}; if (x.value === '') delete tk.codes[x.dataset.cd]; else tk.codes[x.dataset.cd] = +x.value; }, { noSched: true });
      if (x.dataset.uf) return editCell({ kind: 't', t: tk }, 'udf:' + x.dataset.uf, x.value);
      if (x.dataset.sf) { const s = tk.steps.find((q) => q.id === +x.closest('tr').dataset.st); if (!s) return; return mutate(t('edit'), () => { const f = x.dataset.sf; if (f === 'done') s.done = x.checked; else if (f === 'wt') s.wt = Math.max(0.01, parseFloat(x.value.replace(',', '.')) || 1); else s.name = x.value; }); }
      if (x.dataset.f) {
        const f = x.dataset.f;
        if (f === 'rev') return mutate(t('edit'), () => { tk.rev = x.checked; }, { noSched: true });
        if (f === 'notes') return mutate(t('edit'), () => { tk.notes = x.value; }, { noSched: true });
        if (f === 'pctType') return mutate(t('edit'), () => { tk.pctType = x.value; });
        if (f === 'bs' || f === 'bf') {
          const d = P6.parseDate(x.value);
          return mutate(t('edit'), () => { tk[f] = x.value.trim() ? d : null; if (tk.bs != null && tk.bf != null) tk.bdur = P6.durBetween(calOf(tk), tk.bs, tk.bf); }, { noSched: true });
        }
        editCell({ kind: 't', t: tk }, f, x.value);
      } else if (x.dataset.rf) {
        const tr = x.closest('tr'); const rel = S.p.rels.find((r) => r.id === +tr.dataset.rel); if (!rel) return;
        const isPred = rel.s === tk.id;
        mutate(t('edit'), () => {
          if (x.dataset.rf === 'type') rel.type = x.value;
          else if (x.dataset.rf === 'lag') { const v = parseFloat(x.value.replace(',', '.')); if (isNaN(v)) return t('err_num'); rel.lag = v; }
          else if (x.dataset.rf === 'code') {
            const o = S.p.tasks.find((q) => q.code.toLowerCase() === x.value.trim().toLowerCase());
            if (!o || o === tk) return t('err_pred', x.value);
            const np = isPred ? o.id : tk.id, ns = isPred ? tk.id : o.id;
            if (P6.wouldLoop(S.p, np, ns) && !(rel.p === np && rel.s === ns)) return t('err_loop');
            rel.p = np; rel.s = ns;
          }
        });
      } else if (x.dataset.radd) {
        const o = S.p.tasks.find((q) => q.code.toLowerCase() === x.value.trim().toLowerCase());
        if (!o || o === tk) return toast(t('err_pred', x.value), true);
        const isPred = x.dataset.radd === 'p';
        const np = isPred ? o.id : tk.id, ns = isPred ? tk.id : o.id;
        if (S.p.rels.some((r) => r.p === np && r.s === ns)) return toast(t('err_rel_exists'), true);
        if (P6.wouldLoop(S.p, np, ns)) return toast(t('err_loop'), true);
        mutate(t('link'), () => { S.p.rels.push({ id: P6.nextId(S.p), p: np, s: ns, type: 'FS', lag: 0 }); });
      } else if (x.dataset.af) {
        const tr = x.closest('tr'); const a = S.p.asg.find((q) => q.id === +tr.dataset.asg); if (!a) return;
        mutate(t('edit'), () => {
          const f = x.dataset.af, v = parseFloat(String(x.value).replace(',', '.')) || 0;
          if (f === 'as' || f === 'af') { const d = P6.parseDate(x.value); a[f] = x.value.trim() ? d : null; return; }
          if (f === 'qty') { a.qty = v; if (a.manual) a.rem = Math.max(0, v - (a.act || 0)); } else if (f === 'act') { a.manual = true; a.act = v; a.rem = Math.max(0, a.qty - v); } else if (f === 'rem') { const sp = P6.asgSplit(a, tk); a.manual = true; a.act = sp.act; a.rem = v; } else a.rsrc = +x.value;
        }, { noSched: true });
      }
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); e.stopPropagation(); });
  }
  API.showDetails = () => { S.cfg.detOpen = true; saveCfg(); layoutDetails(); renderDetails(); };

  // ================= layout / splitters =================
  function layoutDetails() {
    const d = $('#details');
    d.style.height = S.cfg.detOpen ? S.cfg.detH + 'px' : '';
    d.classList.toggle('collapsed', !S.cfg.detOpen);
    $('#hsplit').style.display = S.cfg.detOpen ? '' : 'none';
    if (gantt) gantt.schedule();
  }
  function bindSplitters() {
    const vs = $('#vsplit');
    vs.addEventListener('mousedown', (e) => {
      const x0 = e.clientX, w0 = $('#tablePane').offsetWidth; vs.classList.add('drag');
      const mv = (ev) => { S.cfg.tableW = Math.max(160, Math.min(innerWidth - 200, w0 + ev.clientX - x0)); $('#tablePane').style.width = S.cfg.tableW + 'px'; };
      const up = () => { vs.classList.remove('drag'); window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); saveCfg(); gantt.schedule(); };
      window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up); e.preventDefault();
    });
    const hs = $('#hsplit');
    hs.addEventListener('mousedown', (e) => {
      const y0 = e.clientY, h0 = $('#details').offsetHeight; hs.classList.add('drag');
      const mv = (ev) => { S.cfg.detH = Math.max(80, Math.min(innerHeight - 260, h0 - (ev.clientY - y0))); $('#details').style.height = S.cfg.detH + 'px'; };
      const up = () => { hs.classList.remove('drag'); window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); saveCfg(); gantt.schedule(); renderRows(); };
      window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up); e.preventDefault();
    });
  }

  // ================= refresh =================
  function refresh(o) {
    if (!S.p) return;
    const prevMin = S.minDay;
    buildView();
    if (S.focus && !S.rowIdx.has(S.focus)) { S.focus = null; }
    for (const k of [...S.sel]) if (!S.rowIdx.has(k) && false) S.sel.delete(k);
    renderHead(); renderRows();
    if (gantt && prevMin !== S.minDay && prevMin) gantt.sc.scrollLeft += (prevMin - S.minDay) * ZOOMS[S.cfg.pxIdx];
    if (App.markUsageDirty) App.markUsageDirty();
    pushGantt();
    if (o && o.details) renderDetails(); else syncDetails();
    updateStatus(); updateToolbarState(); updateProjName();
    if (App.win && App.win !== 'activities' && App.renderWin) App.renderWin();
    if (!document.activeElement || !document.activeElement.closest('#layoutbar')) buildLayoutBar();
  }
  function updateProjName() {
    const b = $('#projBtn'); if (!b || !S.p) return;
    b.textContent = '📁 ' + S.p.name; b.title = t('projects');
    document.title = S.p.name + ' – P6 Web v' + P6.VERSION + (P6.OFFLINE ? ' (Offline)' : '');
    if (App.buildTitle) App.buildTitle();
  }
  function updateStatus() {
    const p = S.p; if (!p) return;
    const crit = p.tasks.filter((x) => x.crit).length;
    const done = p.tasks.filter((x) => x.status === 'C').length;
    const ru = S.ru.get((p.wbs.find((w) => w.parent == null) || {}).id) || {};
    const bl = p.tasks.some((x) => x.bs != null);
    const seg = (s) => `<span class="seg">${s}</span>`;
    $('#statusbar').innerHTML = [
      seg(`${esc(t('activities'))}: <b>${p.tasks.length}</b>`), seg(`${esc(t('selected'))}: <b>${S.sel.size}</b>`),
      seg(`${esc(t('portfolio'))}: <b>${esc(S.cfg.portfolio || t('all_projects'))}</b>`), seg(`${esc(t('access_mode'))}: <b>${esc(t('local'))}</b>`),
      seg(`${esc(t('data_date'))}: <b>${fmtD(p.dataDate)}</b>`), seg(`${esc(t('baseline'))}: <b>${esc(bl ? (p.blName || t('saved_baseline')) : t('current_project'))}</b>`),
      seg(`${esc(t('user'))}: <b>${esc(S.cfg.user || 'USER')}</b>`), seg(`${esc(t('db'))}: <b>${esc(API.dbLabel())}</b>`),
      seg(`${esc(t('start'))}: <b>${fmtD(spanOf(p)[0])}</b>`), seg(`${esc(t('finish'))}: <b>${fmtD(spanOf(p)[1])}</b>`),
      seg(`${esc(t('progress'))}: <b>${ru.pct || 0}%</b> (${done}/${p.tasks.length})`), seg(`${esc(t('critical'))}: <b style="color:var(--danger)">${crit}</b>`),
      p.loops && p.loops.length ? `<span class="warn">⚠ ${esc(t('loops_found', p.loops.slice(0, 3).join(', ')))}</span>` : '',
      p.imported ? `<span title="${esc(t('imported_hint'))}">ⓘ ${esc(t('file_dates'))}</span>` : '',
      '<span class="spacer"></span>',
      `<span>${S.cfg.auto ? '⚡ ' + esc(t('auto_on')) : '⏸ ' + esc(t('auto_off'))}</span>`,
      saveSeg(),
      `<span class="verbadge" title="${esc(P6.versionName())}">v${esc(P6.VERSION)}${P6.OFFLINE ? ' · ' + (S.cfg.lang === 'ar' ? 'أوفلاين' : 'Offline') : ''}</span>`
    ].join('');
  }

  function saveSeg() {
    const st = S.saveState || (S.dirty ? 'dirty' : 'saved'), ar = P6.dir() === 'rtl', hm = S.savedAt ? new Date(S.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '', db = S.dbLabel ? S.dbLabel() : '';
    const L = { dirty: ['● ' + (ar ? 'تغييرات غير محفوظة' : 'Unsaved changes'), '#d97706'], saving: ['◌ ' + (ar ? 'جارٍ الحفظ…' : 'Saving…'), '#d97706'], saved: ['✓ ' + (ar ? 'تم الحفظ' : 'Saved') + (hm ? ' ' + hm : '') + (db ? ' · ' + db : ''), '#2e8b3e'], offline: ['⚠ ' + (ar ? 'محفوظ محلياً – بانتظار المزامنة' : 'Saved locally – waiting to sync') + (hm ? ' ' + hm : ''), '#d97706'], error: ['✖ ' + (ar ? 'فشل الحفظ – اضغط لإعادة المحاولة' : 'Save failed – click to retry'), '#c0392b'], conflict: ['⚠ ' + (ar ? 'تعارض – النسخة المحلية لم تُحفظ' : 'Conflict – local version not saved'), '#c0392b'] }[st] || ['', ''];
    return `<span class="savest" data-save="1" style="cursor:pointer;color:${L[1]}" title="${ar ? 'اضغط للحفظ الآن' : 'Click to save now'}">${esc(L[0])}</span>`;
  }

  // ================= toolbar & menus =================
  const IC = {
    undo: 'M3 7v6h6M3 13a9 9 0 1 0 3-7', redo: 'M21 7v6h-6M21 13a9 9 0 1 1-3-7', plus: 'M12 5v14M5 12h14', wbs: 'M3 7h6l2 2h10v10H3zM12 12v5M9.5 14.5h5',
    mile: 'M12 3l8 9-8 9-8-9z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', indent: 'M3 6h18M11 12h10M11 18h10M3 9l4 3-4 3z', outdent: 'M3 6h18M11 12h10M11 18h10M7 9l-4 3 4 3z',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', unlink: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M3 3l18 18',
    play: 'M7 4l13 8-13 8z', upd: 'M4 4v6h6M20 20v-6h-6M20 10a8 8 0 0 0-14-3L4 10M4 14a8 8 0 0 0 14 3l2-3', flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
    zin: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5M11 8v6M8 11h6', zout: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5M8 11h6', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    today: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M12 13v3', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5', fire: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
    cols: 'M4 4h16v16H4zM9 4v16M15 4v16', dup: 'M8 8h12v12H8zM16 8V4H4v12h4', down: 'M12 4v12M6 12l6 6 6-6M4 21h16', up: 'M12 20V8M6 12l6-6 6 6M4 3h16', chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-8',
    folder: 'M3 6h6l2 2h10v11H3z', cal: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-2-4-2 1-2-1V5h-4v2l-2 1-2-1-2 4 2 1v2l-2 1 2 4 2-1 2 1v2h4v-2l2-1 2 1 2-4-2-1z',
    spot: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z', res: 'M9 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 21v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3M17 4a3 3 0 0 1 0 6M21 21v-3a4 4 0 0 0-3-4', filt: 'M3 4h18l-7 8v7l-4 2v-9z', print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
    expand: 'M6 9l6 6 6-6', collapse: 'M6 15l6-6 6 6', save: 'M5 4h12l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 4 2c-1 .8-1.5 1.2-1.5 2.5M12 17v.5'
  };
  const ic = (n) => (P6.hasIcon(n) ? P6.icon(n) : `<svg viewBox="0 0 24 24"><path d="${IC[n] || ''}"/></svg>`);
  P6.ic = ic;
  const setView = (v) => { S.cfg.view = v; saveCfg(); applyView(); updateToolbarState(); if (gantt) gantt.schedule(); renderRows(); };
  function applyView() { const m = $('#main'); m.classList.toggle('v-table', S.cfg.view === 'table'); m.classList.toggle('v-gantt', S.cfg.view === 'gantt'); }
  const TB = [
    ['print', 'print', () => App.dialogs.printPreview()], ['preview', 'print_preview', () => App.dialogs.printPreview()], '|',
    ['table', 'view_table', () => setView('table')], ['ganttTable', 'view_both', () => setView('both')], ['gantt', 'view_gantt', () => setView('gantt')], ['details', 'toggle_details', () => { S.cfg.detOpen = !S.cfg.detOpen; if (S.cfg.detOpen && S.cfg.dock === 'none') S.cfg.dock = 'details'; saveCfg(); layoutDetails(); renderDetails(); updateToolbarState(); }], '|',
    ['open', 'projects', () => App.dialogs.projects()], ['save', 'commit', () => App.commit()], '|',
    ['undo', 'undo', () => App.doUndo()], ['redo', 'redo', () => App.doRedo()], '|',
    ['add', 'add_activity', () => App.addTask(), 'Insert'], ['mile', 'add_milestone', () => App.addMilestone()], ['wbsadd', 'add_wbs', () => App.addWbs()], ['del', 'delete', () => App.del(), 'Del'], ['copy', 'duplicate', () => App.duplicate()], '|',
    ['indent', 'indent', () => App.indent()], ['outdent', 'outdent', () => App.outdent()], ['link', 'link', () => App.link()], ['unlink', 'unlink', () => App.unlink()], '|',
    ['calc', 'schedule', () => App.schedule(), 'F9', 'pri'], ['update', 'update_progress', () => App.dialogs.updateProgress()], ['baseline', 'baselines', () => App.dialogs.baselines()], ['spot', 'spotlight', () => toggleShow('spot'), '', 'spot'], ['report', 'reports', () => App.dialogs.reports()], '|',
    ['calendar', 'calendars', () => App.dialogs.calendars()], ['resources', 'resources', () => App.dialogs.resources()], ['columns', 'columns', () => App.dialogs.columns()], ['filter', 'filter_custom', () => App.dialogs.filter()], '|',
    ['zout', 'zoom_out', () => zoom(1)], ['zin', 'zoom_in', () => zoom(-1)], ['fit', 'zoom_fit', () => zoomFit()], ['today', 'go_datadate', () => goDate(S.p.dataDate)], ['critical', 'show_critical', () => toggleShow('crit'), '', 'crit'], '|', 'SEARCH'
  ];
  function buildToolbar() {
    const tb = $('#toolbar');
    tb.innerHTML = '';
    TB.forEach((it, i) => {
      if (it === '|') { const s = document.createElement('i'); s.className = 'sep'; tb.appendChild(s); return; }
      if (it === 'SEARCH') {
        const w = document.createElement('div'); w.className = 'sbox';
        w.innerHTML = `${ic('search')}<input id="q" placeholder="${esc(t('search'))}" value="${esc(S.cfg.filter.text)}">`;
        w.querySelector('svg').style.cssText = 'width:15px;height:15px;stroke:var(--muted);fill:none;stroke-width:2';
        tb.appendChild(w);
        const q = w.querySelector('input'); let tm;
        q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { S.cfg.filter.text = q.value; saveCfg(); refresh(); }, 160); });
        return;
      }
      const b = document.createElement('button');
      b.className = 'ib' + (it[4] === 'pri' ? ' pri' : ''); b.dataset.act = it[1]; b.dataset.i = i;
      b.title = t(it[1]) + (it[3] ? ' (' + it[3] + ')' : '');
      b.innerHTML = ic(it[0]) + (it[4] === 'pri' ? `<span>${esc(t(it[1]))}</span>` : '');
      if (it[4] === 'pri') b.classList.add('pri');
      b.onclick = it[2];
      tb.appendChild(b);
    });
    if (App.addSplitTools) App.addSplitTools(tb);
  }
  function updateToolbarState() {
    const tb = $('#toolbar'); if (!tb) return;
    const q = (a) => tb.querySelector(`[data-act="${a}"]`);
    if (q('undo')) q('undo').disabled = !S.undo.length;
    if (q('redo')) q('redo').disabled = !S.redo.length;
    if (q('show_critical')) q('show_critical').classList.toggle('on', S.cfg.show.crit);
    ['table', 'both', 'gantt'].forEach((v) => { const b = q('view_' + v); if (b) b.classList.toggle('on', (S.cfg.view || 'both') === v); });
    if (q('toggle_details')) q('toggle_details').classList.toggle('on', !!S.cfg.detOpen);
    if (q('commit')) q('commit').disabled = false;
    if (q('spotlight')) q('spotlight').classList.toggle('on', !!S.cfg.show.spot);
    const rtg = tb.querySelector('.rels-tg'); if (rtg) rtg.classList.toggle('on', S.cfg.show.rels !== false);
    if (q('indent')) q('indent').disabled = !selWbs().length;
    if (q('outdent')) q('outdent').disabled = !selWbs().length;
  }
  function toggleShow(k) { S.cfg.show[k] = !S.cfg.show[k]; saveCfg(); if (k === 'spot') refresh(); else pushGantt(); updateToolbarState(); buildMenus(); }
  function zoom(dir) {
    const old = ZOOMS[S.cfg.pxIdx];
    const gs = $('#gScroll');
    const centerDay = S.minDay + (gs.scrollLeft + gs.clientWidth / 2) / old;
    S.cfg.pxIdx = Math.max(0, Math.min(ZOOMS.length - 1, S.cfg.pxIdx + dir));
    saveCfg(); pushGantt();
    gs.scrollLeft = (centerDay - S.minDay) * ZOOMS[S.cfg.pxIdx] - gs.clientWidth / 2;
    buildLayoutBar();
  }
  function zoomFit() {
    const gs = $('#gScroll');
    const span = (S.p.finish || S.maxDay) - (S.p.start || S.minDay) + 14;
    const want = (gs.clientWidth - 30) / span;
    let idx = 0;
    ZOOMS.forEach((z, i) => { if (z <= want) idx = Math.max(idx, 0); });
    idx = ZOOMS.findIndex((z) => z <= want); if (idx < 0) idx = ZOOMS.length - 1;
    S.cfg.pxIdx = idx; saveCfg(); pushGantt();
    gs.scrollLeft = Math.max(0, ((S.p.start || S.minDay) - 7 - S.minDay) * ZOOMS[idx]);
    buildLayoutBar();
  }
  function goDate(d) { if (d != null) gantt.scrollToDay(d, 0.35); }

  const LAYOUTS = {
    classic: { cols: ['code', 'name', 'dur', 'es', 'ef', 'tf'], group: 'wbs', sort: 'code', mode: 'all' },
    schedule: { cols: ['code', 'name', 'dur', 'es', 'ef', 'pred', 'succ', 'cstr', 'cdate'], group: 'wbs', sort: 'code', mode: 'all' },
    tracking: { cols: ['code', 'name', 'status', 'dur', 'rem', 'pct', 'es', 'ef', 'as', 'af', 'tf'], group: 'wbs', sort: 'code', mode: 'all' },
    variance: { cols: ['code', 'name', 'es', 'ef', 'bs', 'bf', 'vs', 'vf', 'tf'], group: 'wbs', sort: 'code', mode: 'all' },
    critical: { cols: ['code', 'name', 'dur', 'es', 'ef', 'tf', 'ff', 'pred', 'succ'], group: 'none', sort: 'es', mode: 'critical' },
    flat: { cols: ['code', 'name', 'wbs', 'type', 'status', 'dur', 'pct', 'es', 'ef', 'tf'], group: 'none', sort: 'code', mode: 'all' }
  };
  function applyLayout(k) {
    const L = LAYOUTS[k]; if (!L) return;
    S.cfg.layout = k; S.cfg.grp = null; S.cfg.sorts = null; S.cfg.cols = L.cols.map((c) => ({ k: c, w: ALL_COLS[c].w })); S.cfg.group = L.group; S.cfg.sort = L.sort; S.cfg.sortDir = 1; S.cfg.filter.mode = 'all'; S.cfg.fsel = L.mode === 'critical' ? ['crit'] : L.mode === 'late' ? ['bvar'] : []; S.cfg.fany = false;
    saveCfg(); refresh(); buildMenus(); buildLayoutBar();
  }
  API.applyLayout = applyLayout; API.buildLayoutBar = () => buildLayoutBar();
  const TS = [['day', 36], ['week', 12], ['month', 3], ['quarter', 0.8], ['year', 0.4]].map(([k, v]) => [k, nearZ(v)]);
  function setTimescale(i) { const gs = $('#gScroll'); const old = ZOOMS[S.cfg.pxIdx]; const c = S.minDay + (gs.scrollLeft + gs.clientWidth / 2) / old; S.cfg.pxIdx = i; saveCfg(); pushGantt(); gs.scrollLeft = (c - S.minDay) * ZOOMS[i] - gs.clientWidth / 2; buildLayoutBar(); }
  const BARS = [['base', 'show_baseline'], ['crit', 'show_critical'], ['rels', 'show_rels'], ['labels', 'show_labels'], ['float', 'show_float'], ['today', 'show_today'], ['spot', 'spotlight']];
  function buildLayoutBar() { if (API.drawLayoutBar) API.drawLayoutBar(); }
  const nearestTs = () => TS.reduce((b, x) => (Math.abs(x[1] - S.cfg.pxIdx) < Math.abs(b[1] - S.cfg.pxIdx) ? x : b), TS[0])[1];
  Object.assign(API, { LAYOUTS, TS, zoomLevels: () => ZOOMS.slice(), BARS, setTimescale, nearestTs, toggleShow, saveCfg, layoutDetails, renderDetails, setSel(keys) { S.sel = new Set(keys); S.focus = keys[0] || null; S.anchor = S.focus; selChanged(); } });
  // ---------- File menu features ----------
  API.commit = async function () { await saveNow(); toast(t('committed')); updateStatus(); };
  API.refreshData = async function () {
    const rec = await loadProject(S.p.id);
    if (!rec) return toast(t('nothing_to_refresh'), true);
    const keep = S.p.xer; if (!rec.xer) rec.xer = keep;
    S.p = rec; S.undo = []; S.redo = []; fixSel(); refresh({ details: true }); toast(t('data_refreshed'));
  };
  API.closeAll = async function () { await saveNow(); App.dialogs.projects(); };
  API.exitApp = async function () {
    if (!confirm(t('exit_confirm'))) return;
    await saveNow();
    window.close();
    setTimeout(() => { location.href = '../'; }, 150);
  };
  API.sendProject = async function () {
    const name = (S.p.name || 'project').replace(/[^\w\u0600-\u06ff.-]+/g, '_') + '.xer';
    const file = new File([P6.toXER(S.p)], name, { type: 'text/plain' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: S.p.name }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    download(name, file, 'text/plain');
    toast(t('send_fallback'));
    setTimeout(() => { location.href = 'mailto:?subject=' + encodeURIComponent(S.p.name) + '&body=' + encodeURIComponent(t('send_body', name)); }, 400);
  };
  API.recent = [];
  async function loadRecent() { const l = (await listProjects()).sort((x, y) => y.updated - x.updated).slice(0, 8); API.recent = l.map((x) => ({ id: x.id, name: x.name })); if (S.cfg.__menus) buildMenus(); }
  API.loadRecent = loadRecent;
  async function openRecent(id) { const p = await loadProject(id); if (p) openProject(p); }
  const portfolioSub = () => [{ l: t('all_projects'), ck: !S.cfg.portfolio, fn: () => { S.cfg.portfolio = ''; saveCfg(); updateStatus(); } }, ...Object.keys(S.cfg.portfolios || {}).map((n) => ({ l: n, ck: S.cfg.portfolio === n, fn: () => { S.cfg.portfolio = n; saveCfg(); updateStatus(); } })), '-', { l: t('manage_portfolios') + '…', fn: () => App.dialogs.portfolios() }];
  const MENU_ICON = { new_project: 'newproj', projects: 'open', close_all: 'closeall', page_setup: 'pagesetup', print_setup: 'printsetup', print_preview: 'preview', print: 'print', import: 'import', export: 'export', send_project: 'send', select_portfolio: 'portfolio', commit: 'commit', refresh_data: 'refresh', recent: 'recent', exit: 'exit',
    open_file: 'import', import_update: 'import', import_baseline: 'baseline', import_csv: 'import', paste_import: 'paste', load_sample: 'projects', export_xer: 'export', export_csv: 'export', export_json: 'save',
    undo: 'undo', redo: 'redo', cut: 'cut', copy: 'copy', paste: 'paste', add_activity: 'add', add_milestone: 'mile', add_wbs: 'wbsadd', duplicate: 'copy', delete: 'del', indent: 'indent', outdent: 'outdent', link: 'link', unlink: 'unlink',
    zoom_in: 'zin', zoom_out: 'zout', zoom_fit: 'fit', go_datadate: 'today', go_today: 'today', show_baseline: 'baseline', show_critical: 'critical', columns: 'columns', filter_custom: 'filter', group_sort: 'sort', customize_details: 'details',
    project_settings: 'gear', calendars: 'calendar', wbs_tree: 'wbstree', resources: 'resources', resource_usage: 'people', baselines: 'baseline', reports: 'report', schedule: 'calc', update_progress: 'update', spotlight: 'spot', fp_title: 'trace',
    act_codes_global: 'codes', act_codes_project: 'codes', act_pcodes: 'codes', udf_manage: 'udf', prefs: 'prefs', guide: 'help', shortcuts: 'help', about: 'help', bottom_details: 'details', bottom_usage: 'people', view_table: 'table', view_both: 'ganttTable', view_gantt: 'gantt' };
  API.MENU_ICON = MENU_ICON;
  function menuDefs() {
    const sh = S.cfg.show, F = S.cfg;
    return [
      ['file', [
        ['new_project', () => App.dialogs.newProject(), 'Alt+N'], ['projects', () => App.dialogs.projects(), 'Ctrl+O'], ['close_all', () => App.closeAll(), 'Alt+W'], '-',
        ['page_setup', () => App.dialogs.pageSetup()], ['print_setup', () => App.dialogs.printSetup()], ['print_preview', () => App.dialogs.printPreview()], ['print', () => App.dialogs.printPreview(), 'Ctrl+P'], '-',
        ['import', null, '', false, [
          { l: t('open_file'), i: 'import', fn: () => App.openFile() }, { l: t('import_update'), i: 'import', fn: () => App.openFile('update') }, { l: t('import_baseline'), i: 'baseline', fn: () => App.openFile('baseline') },
          { l: t('import_csv'), i: 'import', fn: () => App.openFile('csv') }, { l: t('paste_import'), i: 'paste', fn: () => App.dialogs.paste() }]],
        ['export', null, '', false, [
          { l: t('export_xer'), i: 'export', k: 'Ctrl+S', fn: () => App.exportXER() }, { l: t('export_csv'), i: 'export', fn: () => App.exportCSV() }, { l: t('export_json'), i: 'save', fn: () => App.exportJSON() }, { l: P6.dir() === 'rtl' ? 'حفظ كملف HTML للمشاركة (مشروع + تمبلت)…' : 'Save as shareable HTML (project + layout)…', i: 'save', fn: () => App.exportShareHtml() }]],
        ['send_project', () => App.sendProject()], '-',
        ['select_portfolio', null, '', false, portfolioSub()], '-',
        ['commit', () => App.commit(), 'F10'], ['refresh_data', () => App.refreshData(), 'F5'], '-',
        ['recent', null, '', false, API.recent.length ? API.recent.map((r) => ({ l: r.name, i: 'projects', ck: S.p && r.id === S.p.id, fn: () => openRecent(r.id) })) : [{ l: t('no_projects'), dis: true }]], '-',
        ['exit', () => App.exitApp()]
      ]],
      ['edit', [
        ['undo', () => App.doUndo(), 'Ctrl+Z'], ['redo', () => App.doRedo(), 'Ctrl+Y'], '-',
        ['cut', () => App.cutSel(), 'Ctrl+X'], ['copy', () => App.copySel(), 'Ctrl+C'], ['paste', () => App.pasteSel(), 'Ctrl+V'], '-',
        ['add_activity', () => App.addTask(), 'Insert'], ['add_milestone', () => App.addMilestone()], ['add_wbs', () => App.addWbs()], ['duplicate', () => App.duplicate(), 'Ctrl+D'], ['delete', () => App.del(), 'Del'], '-',
        ['indent', () => App.indent()], ['outdent', () => App.outdent()], ['link', () => App.link()], ['unlink', () => App.unlink()]
      ]],
      ['view', [
        ...Object.keys(LAYOUTS).map((k) => ['lay_' + k, () => applyLayout(k), '', F.layout === k]), '-',
        ['filter_custom', () => App.dialogs.filter()], ['columns', () => App.dialogs.columns()], ['group_sort', () => App.dialogs.groupSort()],
        ['group_wbs', () => { F.group = F.group === 'wbs' ? 'none' : 'wbs'; saveCfg(); refresh(); buildMenus(); buildLayoutBar(); }, '', F.group === 'wbs'], ['expand_all', () => App.expandAll()], ['collapse_all', () => App.collapseAll()], '-',
        ['show_baseline', () => toggleShow('base'), '', sh.base], ['show_critical', () => toggleShow('crit'), '', sh.crit], ['show_rels', () => toggleShow('rels'), '', sh.rels], ['show_labels', () => toggleShow('labels'), '', sh.labels], ['show_float', () => toggleShow('float'), '', sh.float], ['show_today', () => toggleShow('today'), '', sh.today], '-',
        ['zoom_in', () => zoom(-1)], ['zoom_out', () => zoom(1)], ['zoom_fit', () => zoomFit()], ['go_datadate', () => goDate(S.p.dataDate)], ['go_today', () => goDate(P6.todayDay())], '-',
        ['bottom_details', () => App.setDock('details'), '', F.dock === 'details' && F.detOpen], ['bottom_usage', () => App.setDock('usage'), '', F.dock === 'usage' && F.detOpen], ['bottom_none', () => App.setDock('none'), '', !F.detOpen]
      ]],
      ['enterprise', [
        ['projects', () => App.dialogs.projects(), 'Ctrl+O'], ['resources', () => App.dialogs.resources()], ['resource_usage', () => App.setDock('usage')], ['calendars', () => App.dialogs.calendars()], ['baselines', () => App.dialogs.baselines()]
      ]],
      ['project', [
        ['project_settings', () => App.dialogs.settings()], ['calendars', () => App.dialogs.calendars()], ['wbs_tree', () => App.dialogs.wbs()], ['resources', () => App.dialogs.resources()], '-',
        ['baselines', () => App.dialogs.baselines()], ['reports', () => App.dialogs.reports()]
      ]],
      ['tools', [
        ['schedule', () => App.schedule(), 'F9'], ['auto_schedule', () => { F.auto = !F.auto; saveCfg(); updateStatus(); buildMenus(); if (F.auto) App.runSchedule(); }, '', F.auto], '-',
        ['update_progress', () => App.dialogs.updateProgress()], ['spotlight', () => toggleShow('spot'), '', sh.spot], ['fp_title', () => App.dialogs.floatPaths()], ['baselines', () => App.dialogs.baselines()], ['reports', () => App.dialogs.reports()]
      ]],
      ['admin', [['act_codes_global', () => App.dialogs.codes('acg')], ['act_codes_project', () => App.dialogs.codes('acp')], ['act_pcodes', () => App.dialogs.codes('pc')], ['udf_manage', () => App.dialogs.udf()], '-', ['prefs', () => App.dialogs.prefs()], ['reset_layout', () => App.applyLayout('classic')], ['wipe_data', () => App.dialogs.prefs()]]],
      ['help', [['guide', () => App.dialogs.help()], ['load_sample', () => App.loadSample()], ['shortcuts', () => App.dialogs.shortcuts()], ['about', () => App.dialogs.about()], ['dl_offline', () => App.downloadOffline()]]]
    ];
  }
  API.baseMenuDefs = () => menuDefs();
  function buildMenus(forceOpen) {
    S.cfg.__menus = 1;
    const mb = $('#menubar');
    const open = mb.querySelector('.menu.open');
    const openId = forceOpen || (open ? open.dataset.id : null);
    mb.innerHTML = '';
    for (const [id, items] of (API.menuDefs ? API.menuDefs() : menuDefs())) {
      const m = document.createElement('div'); m.className = 'menu' + (openId === id ? ' open' : ''); m.dataset.id = id;
      const ico = (k) => (MENU_ICON[k] && P6.hasIcon(MENU_ICON[k]) ? P6.icon(MENU_ICON[k]) : '');
      m.innerHTML = `<button>${esc(t('m_' + id))}</button><div class="dd" dir="${P6.dir()}">${items.map((it, i) => (it === '-' ? '<hr>' : `<button class="it${it[5] ? ' dis' : ''}" data-i="${i}"><span class="ico2">${ico(it[0])}</span>${it[3] ? '<span class="ck">✓</span>' : ''}${esc(t(it[0]))}${it[4] ? '<span class="k">▸</span>' : `<span class="k">${esc(it[2] || '')}</span>`}</button>`)).join('')}</div>`;
      m.querySelector('button').onclick = (e) => { e.stopPropagation(); const was = m.classList.contains('open'); mb.querySelectorAll('.menu').forEach((x) => x.classList.remove('open')); if (!was) { buildMenus(id); } };
      const dd = m.querySelector('.dd');
      const openSub = (b) => { const it = items[+b.dataset.i]; if (!it || !it[4]) return; const r = b.getBoundingClientRect(); App.popMenu(it[4], P6.dir() === 'rtl' ? r.left - 200 : r.right - 2, r.top - 3); };
      dd.onclick = (e) => { const b = e.target.closest('.it'); if (!b || b.classList.contains('dis')) return; const it = items[+b.dataset.i]; if (it[4]) return openSub(b); m.classList.remove('open'); if (it[1]) it[1](); };
      dd.addEventListener('mouseover', (e) => { const b = e.target.closest('.it'); if (!b) return; document.querySelectorAll('.pmenu').forEach((x) => x.remove()); if (items[+b.dataset.i] && items[+b.dataset.i][4]) openSub(b); });
      m.addEventListener('mouseenter', () => { if (mb.querySelector('.menu.open') && !m.classList.contains('open')) { buildMenus(id); } });
      mb.appendChild(m);
    }
  }

  // ================= files =================
  let pendingMode = null;
  API.openFile = function (mode) { pendingMode = mode || 'open'; const f = $('#fileInput'); f.value = ''; f.accept = mode === 'csv' ? '.csv,.tsv,.txt' : '.xer,.xml,.csv,.tsv,.txt,.json,.p6web'; f.click(); };
  async function handleFile(file, mode) {
    mode = mode || 'open';
    const name = file.name, ext = name.split('.').pop().toLowerCase();
    try {
      const buf = await file.arrayBuffer();
      const text = P6.decodeBuffer(buf);
      if (mode === 'csv' || ext === 'csv' || ext === 'tsv' || (ext === 'txt' && !/^ERMHDR/.test(text))) return App.dialogs.importCsv(text, name);
      let p;
      if (ext === 'json' || ext === 'p6web') { p = JSON.parse(text); if (!p.tasks) throw new Error('bad json'); p.xer = null; }
      else if (ext === 'xml' || /^\s*<\?xml/.test(text)) p = P6.fromPMXML(text);
      else {
        const x = P6.parseXER(text);
        const list = P6.xerProjects(x);
        if (list.length > 1) { const id = await App.dialogs.pickProject(list, name); if (!id) return; p = P6.fromXER(x, id); }
        else p = P6.fromXER(x, list[0] && list[0].id);
      }
      if (!p.name || p.name === 'Project') p.name = name.replace(/\.[^.]+$/, '');
      if (mode === 'baseline') return applyBaselineFrom(p);
      if (mode === 'update') return applyUpdate(p);
      openProject(p, name);
    } catch (e) { console.error(e); toast(t('err_read', e.message || e), true); }
  }
  function applyBaselineFrom(q) {
    const by = new Map(q.tasks.map((x) => [x.code.toLowerCase(), x]));
    let n = 0;
    const QM = P6.metrics(q);
    mutate(t('import_baseline'), () => {
      S.p.blName = q.name || 'Imported';
      const qr = new Map(q.rsrc.map((r) => [r.id, r.short])), qa = new Map(q.asg.map((x) => [x.task + '|' + qr.get(x.rsrc), x.qty])), qt = new Map(q.tasks.map((x) => [x.id, x.code.toLowerCase()])); void qt;
      const sr = new Map(S.p.rsrc.map((r) => [r.id, r.short]));
      for (const x of S.p.asg) { const tk0 = S.p.tasks.find((z) => z.id === x.task), o0 = tk0 && by.get(tk0.code.toLowerCase()); if (o0) { const v = qa.get(o0.id + '|' + sr.get(x.rsrc)); if (v != null) x.bq = v; } }
      for (const tk of S.p.tasks) { const o = by.get(tk.code.toLowerCase()); if (o) { const mm = QM.T.get(o.id); tk.bcost = mm.bc; tk.bunits = mm.bu_L; tk.bs = o.status === 'C' && o.as != null ? o.as : o.es; tk.bf = o.status === 'C' && o.af != null ? o.af : o.ef; tk.bdur = o.dur; n++; } }
    }, { noSched: true });
    S.cfg.show.base = true; pushGantt(); toast(t('baseline_applied', n));
  }
  function applyUpdate(q) {
    const old = S.p, by = new Map(old.tasks.map((x) => [x.code.toLowerCase(), x]));
    let n = 0;
    q.tasks.forEach((tk) => { const o = by.get(tk.code.toLowerCase()); if (o) { tk.bs = o.bs; tk.bf = o.bf; tk.bdur = o.bdur; n++; } });
    q.id = old.id; q.name = old.name; q.blName = old.blName;
    S.undo.push({ label: t('import_update'), snap: snapshot() });
    const keepX = q.xer;
    S.p = q; S.p.xer = keepX || old.xer; rawSaved = null;
    scheduleSave(); fixSel(); refresh({ details: true });
    toast(t('update_applied', n, q.tasks.length - n));
  }
  function openProject(p, fname) {
    if (S.p && S.dirty) saveNow();
    if (!p.meta) p.meta = { eps: API._pendingEps || 'root', code: API.nextCode(fname || p.name), status: 'Active', manager: '' };
    API._pendingEps = null;
    P6.ensureBaselines(p); S.p = p; S.sel.clear(); S.focus = null; S.cell = null; S.undo = []; S.redo = []; S.collapsed.clear(); rawSaved = null;
    if (S.cfg.group === 'wbs') for (const w of p.wbs) if (w.parent != null && p.wbs.filter((q) => q.parent == null).length === 1 && p.wbs.length > 60) S.collapsed.add(w.id);
    scheduleSave();
    refresh({ details: true });
    setTimeout(() => { zoomFit(); }, 30);
    if (fname) toast(t('opened', fname, p.tasks.length));
  }
  API.downloadOffline = () => { if (P6.OFFLINE) return toast(S.cfg.lang === 'ar' ? 'أنت تستخدم النسخة الأوفلاين بالفعل: v' + P6.VERSION : 'You are already using the offline copy: v' + P6.VERSION); const a = document.createElement('a'); a.href = 'offline/' + P6.offlineFile(); a.download = P6.offlineFile(); document.body.appendChild(a); a.click(); a.remove(); };
  API.nextCode = (name) => { const b = String(name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[^A-Za-z0-9_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20); if (b.length >= 2) return b.toUpperCase(); S.cfg.projSeq = (S.cfg.projSeq || 0) + 1; saveCfg(); return 'PRJ-' + String(S.cfg.projSeq).padStart(3, '0'); };
  API.openProject = openProject; API.idb = idb; API.saveNowP = saveNow; API.download = download;
  API.loadSample = () => { const p = P6.sampleProject(); p.name = t('sample_name'); openProject(p); };
  API.exportXER = () => {
    if (S.cfg.auto === false && S.p) { /* keep */ }
    download((S.p.name || 'project').replace(/[^\w؀-ۿ.-]+/g, '_') + '.xer', P6.toXER(S.p), 'text/plain');
    toast(t('exported'));
  };
  API.exportCSV = () => { download((S.p.name || 'project').replace(/[^\w؀-ۿ.-]+/g, '_') + '.csv', P6.toCSV(S.p), 'text/csv;charset=utf-8'); toast(t('exported')); };
  API.exportJSON = () => { download((S.p.name || 'project').replace(/[^\w؀-ۿ.-]+/g, '_') + '.p6web', json(S.p), 'application/json'); toast(t('exported')); };

  // ================= language / theme =================
  P6.dir = () => (S.cfg.lang === 'ar' ? 'rtl' : 'ltr');
  function applyLang() {
    P6.setLang(S.cfg.lang);
    document.documentElement.lang = S.cfg.lang; document.documentElement.dir = P6.dir();
    $('#langBtn').textContent = S.cfg.lang === 'ar' ? 'EN' : 'عربي';
    document.documentElement.dataset.theme = S.cfg.theme;
    $('#themeBtn').innerHTML = S.cfg.theme === 'p6' ? 'P6' : S.cfg.theme === 'dark' ? '☀' : '☾';
    $('#themeBtn').title = t('theme_cycle');
  }
  API.setLang = (l) => { S.cfg.lang = l; saveCfg(); applyLang(); buildMenus(); buildToolbar(); if (App.buildChrome) App.buildChrome(); if (S.p) refresh({ details: true }); };

  // ================= boot =================
  API.boot = async function () {
    if (App.joinFromHash) App.joinFromHash();
    loadCfg();
    if (App.applySharedCfg) App.applySharedCfg();
    applyLang();
    $('#tablePane').style.width = S.cfg.tableW + 'px';
    gantt = new P6.Gantt($('#gHead'), $('#gScroll'));
    gantt.o.cb = ganttCb();
    API.gantt = gantt; API.S = S;
    gantt.sc.addEventListener('scroll', () => { renderRows(); }, { passive: true });
    bindTable(); bindDetails(); bindSplitters();
    applyView(); buildMenus(); buildToolbar(); App.initP6UI(); loadRecent(); App.applyFont(); App.applyBars(); App.applyScale && App.applyScale(); App.drawWinTabs(); setTimeout(() => App.applyHint(), 0); if (P6.bindDetExtra) P6.bindDetExtra(); layoutDetails();
    $('#langBtn').onclick = () => API.setLang(S.cfg.lang === 'ar' ? 'en' : 'ar');
    $('#themeBtn').onclick = () => { S.cfg.theme = ({ p6: 'light', light: 'dark', dark: 'p6' })[S.cfg.theme] || 'p6'; saveCfg(); applyLang(); };
    $('#projBtn').onclick = () => API.dialogs.projects();
    document.addEventListener('click', (e) => { document.querySelectorAll('.pop').forEach((x) => x.remove()); if (!e.target.closest('.menu')) document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open')); $('#ctx').hidden = true; });
    $('#fileInput').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) handleFile(f, pendingMode); });
    // drag & drop files
    let dc = 0;
    addEventListener('dragenter', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dc++; $('#dropzone').hidden = false; } });
    addEventListener('dragleave', () => { if (--dc <= 0) { dc = 0; $('#dropzone').hidden = true; } });
    addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    addEventListener('drop', (e) => { dc = 0; $('#dropzone').hidden = true; const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); handleFile(f, 'open'); } });
    // keyboard
    addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
      if (e.key === 'F9') { e.preventDefault(); API.schedule(); }
      else if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); API.exportXER(); }
      else if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); API.dialogs.printPreview(); }
      else if (e.key === 'F10') { e.preventDefault(); API.commit(); }
      else if (e.key === 'F5') { e.preventDefault(); API.refreshData(); }
      else if (e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); API.dialogs.newProject(); }
      else if (e.altKey && e.key.toLowerCase() === 'w') { e.preventDefault(); API.closeAll(); }
      else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); API.dialogs.projects(); }
      else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); API.dialogs.find(); }
      else if (e.key === 'F3') { e.preventDefault(); API.findNext(e.shiftKey); }
      else if (mod && e.key.toLowerCase() === 'r') { e.preventDefault(); API.dialogs.replace(); }
      else if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); API.fillDown(); }
      else if (e.key === 'F7') { e.preventDefault(); API.toggleSpell(); }
      else if (e.altKey && e.key === 'F1') { e.preventDefault(); S.cfg.hint = S.cfg.hint === false; saveCfg(); API.applyHint(); buildMenus(); }
      else if (mod && e.key.toLowerCase() === 'd' && !typing) { e.preventDefault(); API.duplicate(); }
      else if (e.key === 'Escape') { $('#ctx').hidden = true; }
    });
    addEventListener('wheel', (e) => { if (e.ctrlKey && e.target.closest && e.target.closest('#ganttPane')) { e.preventDefault(); zoom(e.deltaY > 0 ? 1 : -1); } }, { passive: false });
    addEventListener('beforeunload', (e) => { if (S.dirty || S.saving || S.saveState === 'error' || S.saveState === 'conflict') { saveNow(); e.preventDefault(); e.returnValue = ''; return ''; } });
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-save]')) { clearTimeout(saveTimer); saveNow(); } });
    addEventListener('resize', () => { renderRows(); gantt.schedule(); });
    if (App.loginScreen) await App.loginScreen();
    if (App.driveCheck) App.driveCheck();
    // load project
    let p = null;
    try { const last = localStorage.getItem(API.lastKey()); if (last) p = await loadProject(last); } catch (e) { p = null; }
    const shp = App.consumeShared && App.consumeShared(); if (shp) p = shp;
    if (!p) { p = P6.sampleProject(); p.name = t('sample_name'); }
    P6.ensureBaselines(p); S.p = p; if (shp) { S.dirty = true; scheduleSave(); } refresh({ details: true });
    setTimeout(() => { zoomFit(); renderRows(); App.applyHint(); }, 40);
    // PWA-ish: keep an app-ready marker for tests
    document.body.dataset.ready = '1';
  };

  Object.assign(API, { rawValue, zoom, zoomFit, setRowH(h) { RH = h; document.documentElement.style.setProperty('--rowh', h + 'px'); }, getRH: () => RH, selectKeys(k) { return API.setSel(k); }, goDate, setView, applyView, DEF_TABS, ensureVisible, getCtx: () => S.ctx, mutate, refresh, toast, listProjects, loadProject, deleteProject, saveNow, selectRow, selTasks, selWbs, focusTask, taskById, wbsById, calOf, fmtD, fmtN, setStatus, setPct, setPct, applyField, handleFile, buildMenus, buildToolbar, goDate, scheduleSave, json, ALL_COLS, DEF_COLS, renderHead, renderRows, ZOOMS, restoreFrom: restore, download, matchesFilter });
  g.App.dialogs = {};
})(window);
