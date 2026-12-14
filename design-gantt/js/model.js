/* Design Gantt — reads the SAR "Design Submission Tracker" workbook and turns it into a schedule model.
 *
 * Only two date columns drive the chart: "Submission Date" and "Approval Date". Each is either an ACTUAL or a FORECAST
 * date — the data date tells which: up to the data date it is actual, after it it is forecast. Nothing else is calculated.
 * Pure logic, no DOM: runs in the browser (script tag) and in Node (tests).
 * Dates are Excel serial numbers (integers) throughout, so there are no time-zone surprises.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Model = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EPOCH = 25569; // Excel serial of 1970-01-01

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function colToNum(s) { var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n; }
  function numToCol(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function unesc(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (_, e) {
      if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'amp') return '&';
      if (e === 'quot') return '"'; if (e === 'apos') return "'";
      return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    });
  }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); }
  function serialToDate(n) { return new Date((n - EPOCH) * 864e5); }
  function dateToSerial(d) { return Math.floor(d.getTime() / 864e5) + EPOCH; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(n) {
    if (!isNum(n)) return '';
    var d = serialToDate(n);
    return String(d.getUTCDate()).padStart(2, '0') + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(2);
  }

  /* ---------- workbook XML readers ---------- */
  function parseSharedStrings(xml) {
    var out = [], re = /<si\b[^>]*>([\s\S]*?)<\/si>/g, m;
    while ((m = re.exec(xml))) {
      var t = '', r = /<t\b[^>]*>([\s\S]*?)<\/t>/g, x;
      while ((x = r.exec(m[1]))) t += unesc(x[1]);
      out.push(t);
    }
    return out;
  }

  /* Sheet XML -> { cells: {'C5': value}, rows: {5: {outline, hidden}} }. Numbers stay numbers, text stays text. */
  function parseSheet(xml, sst) {
    var cells = {}, rows = {};
    var rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, rm;
    while ((rm = rowRe.exec(xml))) {
      var ra = rm[1], rn = +(/\br="(\d+)"/.exec(ra) || [])[1];
      if (!rn) continue;
      var ol = /\boutlineLevel="(\d+)"/.exec(ra), hid = /\bhidden="(1|true)"/.exec(ra);
      rows[rn] = { outline: ol ? +ol[1] : 0, hidden: !!hid };
      if (!rm[2]) continue;
      var cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm;
      while ((cm = cRe.exec(rm[2]))) {
        var ca = cm[1], ref = (/\br="([A-Z]+\d+)"/.exec(ca) || [])[1];
        if (!ref || !cm[2]) continue;
        var t = (/\bt="(\w+)"/.exec(ca) || [])[1];
        var v = /<v>([\s\S]*?)<\/v>/.exec(cm[2]), val;
        if (t === 'inlineStr') {
          var tt = '', tr = /<t\b[^>]*>([\s\S]*?)<\/t>/g, tx;
          while ((tx = tr.exec(cm[2]))) tt += unesc(tx[1]);
          val = tt;
        } else if (!v) continue;
        else if (t === 's') val = sst[+v[1]];
        else if (t === 'str') val = unesc(v[1]);
        else if (t === 'e') val = { error: v[1] };
        else if (t === 'b') val = v[1] === '1';
        else val = parseFloat(v[1]);
        cells[ref] = val;
      }
    }
    return { cells: cells, rows: rows };
  }

  async function readText(zip, path) {
    var f = zip.file(path);
    return f ? f.async('string') : null;
  }

  /* Which worksheet file holds the tracker? Prefer the sheet called "Tracker", else the first visible sheet that has the header labels. */
  async function locateSheets(zip) {
    var wb = await readText(zip, 'xl/workbook.xml');
    var rels = await readText(zip, 'xl/_rels/workbook.xml.rels');
    if (!wb || !rels) throw new Error('This is not an Excel (.xlsx) workbook.');
    var relMap = {}, rr = /<Relationship\b([^>]*?)\/?>/g, m;
    while ((m = rr.exec(rels))) {
      var id = /\bId="([^"]+)"/.exec(m[1]), tg = /\bTarget="([^"]+)"/.exec(m[1]);
      if (id && tg) relMap[id[1]] = tg[1].replace(/^\/?(xl\/)?/, 'xl/');
    }
    var sheets = [], sr = /<sheet\b([^>]*?)\/>/g;
    while ((m = sr.exec(wb))) {
      var nm = /\bname="([^"]*)"/.exec(m[1]), rid = /\br:id="([^"]+)"/.exec(m[1]), st = /\bstate="(\w+)"/.exec(m[1]);
      if (nm && rid && relMap[rid[1]]) sheets.push({ name: unesc(nm[1]), path: relMap[rid[1]], hidden: !!st && st[1] !== 'visible', index: sheets.length });
    }
    return { sheets: sheets, workbookXml: wb, relsXml: rels };
  }

  /* ---------- header detection ---------- */
  var GLOBAL_LABELS = [
    [/^programme/, 'programme'], [/^project code/, 'code'], [/^project\s*\/\s*element|^element|^project name/, 'name'],
    // the dates may be called "Submission Date" / "Approval Date" or "Last Submission Date" / "Last Review Date"
    [/^(last\s+)?submission date/, 'ps'], [/^(approval date|last review date)/, 'pa'], [/^target date/, 'tgt'], [/^priority/, 'pri'], [/^status$/, 'subst'], [/^code$/, 'fcode'],
    // "Submittal No" = how many times it has been submitted (first = 1); older workbooks call it "Rev No"
    [/^(rev(ision)?|submittal)(\s*(no\.?|number))?$/, 'rev'], [/main challenges|^notes|^remarks/, 'notes'], [/^lvl/, 'lvl']
  ];

  function detectLayout(sheet) {
    var cells = sheet.cells, hdrRow = 0, c, r;
    for (r = 1; r <= 60 && !hdrRow; r++)
      for (c = 1; c <= 120; c++) { var v = cells[numToCol(c) + r]; if (typeof v === 'string' && /^(last\s+)?submission date/.test(norm(v))) { hdrRow = r; break; } }
    if (!hdrRow) throw new Error('Could not find the "Submission Date" / "Approval Date" columns. Is this the Design Submission Tracker?');
    var lastCol = 1, g = {};
    for (c = 1; c <= 120; c++) if (cells[numToCol(c) + hdrRow] != null) lastCol = c;
    for (c = 1; c <= lastCol; c++) {
      // headers may sit on the row above (merged cells such as "Project / Element")
      var labs = [norm(cells[numToCol(c) + hdrRow]), norm(cells[numToCol(c) + (hdrRow - 1)])];
      for (var j = 0; j < GLOBAL_LABELS.length; j++)
        if (g[GLOBAL_LABELS[j][1]] == null && (GLOBAL_LABELS[j][0].test(labs[0]) || GLOBAL_LABELS[j][0].test(labs[1]))) { g[GLOBAL_LABELS[j][1]] = c; break; }
    }
    if (!g.name) throw new Error('Could not find the "Project / Element" column.');
    if (!g.pa) throw new Error('Could not find the "Approval Date" column next to "Submission Date".');
    // the SAR review code that belongs to these two dates: the nearest "SAR code" column to the left of Submission Date
    // (the "final" code is the code of the last design stage that has one, so all SAR code columns left of it are kept, nearest first)
    g.sars = [];
    for (c = g.ps - 1; c >= 1; c--) if (/^sar code/.test(norm(cells[numToCol(c) + hdrRow]))) { g.sars.push(c); if (!g.sar) g.sar = c; }
    return { hdrRow: hdrRow, g: g };
  }

  function readControls(cells, hdrRow) {
    var meta = { dataDate: null, refs: {} };
    for (var r = 1; r < hdrRow; r++)
      if (/^data date/.test(norm(cells['A' + r])) && isNum(cells['C' + r])) { meta.dataDate = cells['C' + r]; meta.refs.dd = 'C' + r; }
      if (/^at-?risk window/.test(norm(cells['A' + r])) && isNum(cells['C' + r])) meta.refs.win = 'C' + r;
    return meta;
  }

  /* Priority as a number (1 = highest). A blank or "-" sorts last. */
  function priNum(v) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : Infinity; }

  /* The submittal status typed in the Tracker's "Status" column (a drop-down). */
  var SUBMITTAL = ['Not Submitted', 'Partialy Submitted', 'Submitted', 'Under Review', 'Approved'];
  function canonStatus(v) {
    var k = norm(v).replace(/partially/, 'partialy');
    for (var i = 0; i < SUBMITTAL.length; i++) if (norm(SUBMITTAL[i]) === k) return SUBMITTAL[i];
    return v ? String(v).trim() : '';
  }

  /* ---------- status by data date ----------
   *  Actual      approval date reached (on or before the data date)
   *  In progress submitted (submission date reached) and approval still ahead
   *  Forecast    submission date still ahead
   */
  function statusOf(ps, pa, cut) {
    if (!isNum(ps) && !isNum(pa)) return 'No dates';
    if (isNum(pa) && pa <= cut) return 'Actual';
    if (isNum(ps) && ps <= cut) return 'In progress';
    return 'Forecast';
  }
  /* Submission and Approval are MILESTONES (points), not activities. Each is actual up to the data date, forecast after it. */
  function milestones(ps, pa, code, cut) {
    var out = [];
    if (isNum(ps)) out.push({ t: 'sub', d: ps, actual: ps <= cut });
    if (isNum(pa)) out.push({ t: 'app', d: pa, actual: pa <= cut, code: code || '' });
    return out;
  }

  /* A level-1 project is one BAR for its whole period: solid up to the data date (actual), hatched after it (forecast). */
  function segsOf(ps, pa, cut) {
    var a = isNum(ps) ? ps : pa, b = isNum(pa) ? pa : ps;
    if (!isNum(a)) return [];
    if (a > b) { var t = a; a = b; b = t; }
    var out = [];
    if (a <= cut) out.push({ t: 'actual', s: a, e: Math.min(b, cut) });
    if (b > cut) out.push({ t: 'forecast', s: Math.max(a, cut + 1), e: b });
    return out;
  }

  /* ---------- the reader ---------- */
  async function readWorkbook(zip, opts) {
    opts = opts || {};
    var loc = await locateSheets(zip);
    var sstXml = await readText(zip, 'xl/sharedStrings.xml');
    var sst = sstXml ? parseSharedStrings(sstXml) : [];
    var chosen = loc.sheets.filter(function (s) { return /^tracker$/i.test(s.name); })[0], sheet, layout, err;
    var candidates = chosen ? [chosen] : loc.sheets.filter(function (s) { return !s.hidden && !/gantt/i.test(s.name); });
    for (var i = 0; i < candidates.length && !layout; i++) {
      try { sheet = parseSheet(await readText(zip, candidates[i].path), sst); layout = detectLayout(sheet); chosen = candidates[i]; }
      catch (e) { err = e; }
    }
    if (!layout) throw err || new Error('No tracker sheet found.');
    var cells = sheet.cells, G = layout.g;
    var meta = readControls(cells, layout.hdrRow);
    meta.sheetName = chosen.name;
    function txt(col, r) { var v = col ? cells[numToCol(col) + r] : undefined; return v == null || typeof v === 'object' ? '' : typeof v === 'number' ? String(v) : String(v).trim(); }
    function dt(col, r) { var v = col ? cells[numToCol(col) + r] : undefined; return isNum(v) && v > 20000 && v < 80000 ? Math.round(v) : null; } // 2024–2118
    // With a "Code" column the code is only what is typed there; the stage SAR code columns are a fallback for workbooks that have no Code column.
    function finalCode(r) { if (G.fcode) return txt(G.fcode, r).toUpperCase(); for (var i = 0; i < (G.sars || []).length; i++) { var v = txt(G.sars[i], r).toUpperCase(); if (v) return v; } return ''; }
    var lastRow = 0;
    Object.keys(cells).forEach(function (k) { var rn = +k.replace(/\D/g, ''); if (rn > lastRow) lastRow = rn; });
    var projects = [], cur = null, chain = false;
    // The Lvl column (P / E) can go out of step with the rows (e.g. rows sorted in Excel without that column). When a row that has a Project Code is marked "E",
    // Lvl is not trusted and a project is simply a row with a Project Code.
    var lvlStale = false, lvlMismatch = 0;
    if (G.lvl && G.code) for (var q = layout.hdrRow + 1; q <= lastRow && !lvlStale; q++) { var qc = txt(G.code, q); if (qc && qc !== '-' && txt(G.lvl, q).toUpperCase() === 'E') lvlStale = true; }
    for (var r = layout.hdrRow + 1; r <= lastRow; r++) {
      var lvl = txt(G.lvl, r).toUpperCase(), prog = txt(G.programme, r), name = txt(G.name, r), pcode = txt(G.code, r);
      var line = { row: r, name: name, rev: txt(G.rev, r), pri: priNum(txt(G.pri, r)), subst: canonStatus(txt(G.subst, r)), notes: txt(G.notes, r), ps: dt(G.ps, r), pa: dt(G.pa, r), tgt: G.tgt ? dt(G.tgt, r) : null, code: finalCode(r), strPs: typeof cells[numToCol(G.ps) + r] === 'string' };
      if (lvlStale) { var want = pcode && pcode !== '-' ? 'P' : 'E'; if (lvl && lvl !== want) lvlMismatch++; lvl = want; if (want === 'E' && !name) { cur = cur; } }
      if (lvl === 'P' || (lvl !== 'E' && !!prog)) {
        if (!name && !pcode) { cur = null; chain = false; continue; } // a bare "NSR" row is only a separator
        // a "project" row with no project code straight under another project is really one of its lines (e.g. the 0583 packages)
        if (chain && cur && !pcode && prog === cur.programme) { cur.elements.push(line); continue; }
        cur = { row: r, programme: prog, code: pcode, name: name, notes: line.notes, ps: line.ps, pa: line.pa, tgt: line.tgt, sar: line.code, subst: line.subst, rev: line.rev, pri: line.pri, elements: [] };
        projects.push(cur); chain = !!pcode;
        continue;
      }
      if (!name || !cur) continue;
      cur.elements.push(line);
    }
    var lastContent = layout.hdrRow;
    for (var rc = layout.hdrRow + 1; rc <= lastRow; rc++) if (txt(G.name, rc) || txt(G.programme, rc) || txt(G.code, rc)) lastContent = rc;
    meta.lvlStale = lvlStale ? lvlMismatch : 0;
    var model = { meta: meta, projects: projects, layout: { hdrRow: layout.hdrRow, lastContent: lastContent, lastRow: lastRow, sheet: chosen.name, g: (function () { var o = {}; Object.keys(G).forEach(function (k) { if (!Array.isArray(G[k])) o[k] = numToCol(G[k]); }); o.sars = (G.sars || []).map(function (x) { return numToCol(x); }); return o; })() } };
    var cut = opts.dataDate != null ? opts.dataDate : meta.dataDate;
    if (!isNum(cut)) cut = dateToSerial(new Date());
    meta.workbookDataDate = meta.dataDate;
    recalc(model, cut);
    return model;
  }

  /* ---------- dates / status typed on the site ----------
   * manual[key] = { ps, pa, st, base: { ps, pa, st } } with key = "<tracker row>|<element name>". `base` is what the workbook held when the edit was made:
   * when the workbook has changed since (someone updated the online tracker), the online value wins and the edit is dropped. Returns the Tracker cells to write. */
  function applyManual(model, manual) {
    var out = { applied: [], stale: [], edits: [] }, g = model.layout.g;
    model.projects.forEach(function (p) {
      p.elements.forEach(function (e) {
        var key = manualKey(e), m = manual && manual[key];
        if (!m) return;
        var b = m.base || {};
        if (b.ps !== (isNum(e.ps) ? e.ps : null) || b.pa !== (isNum(e.pa) ? e.pa : null) || (b.st || '') !== (e.subst || '')) { out.stale.push(key); return; }
        if (isNum(e.tgt) && e.tgt === e.pa) e.tgt = isNum(m.pa) ? m.pa : null; // the Target Date column follows the Review Date
        e.ps = isNum(m.ps) ? m.ps : null; e.pa = isNum(m.pa) ? m.pa : null; e.subst = canonStatus(m.st || ''); e.strPs = false; e.manual = true;
        out.applied.push({ key: key, row: e.row, name: e.name });
        out.edits.push({ row: e.row, col: g.ps, value: e.ps }, { row: e.row, col: g.pa, value: e.pa });
        if (g.subst) out.edits.push({ row: e.row, col: g.subst, value: e.subst || null });
      });
    });
    model.manual = out;
    return out;
  }
  function manualKey(e) { return e.row + '|' + norm2(e.name); }

  function recalc(model, cut) {
    model.meta.cut = cut;
    model.projects.forEach(function (p) {
      p.elements.forEach(function (e) { e.dateStatus = statusOf(e.ps, e.pa, cut); e.status = e.subst || 'No status'; });
      // level 1 (the project): Submission = MIN of its elements' submission dates, Approval = MAX of their approval dates;
      // a project without dated elements keeps the dates typed on its own row
      var ps = p.elements.map(function (e) { return e.ps; }).filter(isNum), pa = p.elements.map(function (e) { return e.pa; }).filter(isNum);
      p.eps = ps.length ? Math.min.apply(null, ps) : (isNum(p.ps) ? p.ps : null);
      p.epa = pa.length ? Math.max.apply(null, pa) : (isNum(p.pa) ? p.pa : null);
      p.status = '';
    });
    model.stats = computeStats(model);
    model.checks = runChecks(model);
  }

  function computeStats(model) {
    var st = { projects: model.projects.length, elements: 0, codes: { A: 0, B: 0, C: 0, D: 0, none: 0 }, counts: { 'Not Submitted': 0, 'Partialy Submitted': 0, 'Submitted': 0, 'Under Review': 0, 'Approved': 0, 'No status': 0 }, first: null, last: null };
    model.projects.forEach(function (p) {
      p.elements.forEach(function (e) { st.elements++; st.counts[e.status] = (st.counts[e.status] || 0) + 1; st.codes[/^[ABCD]$/.test(e.code) ? e.code : 'none']++; });
      [p.eps, p.epa].forEach(function (d) { if (isNum(d)) { st.first = st.first == null ? d : Math.min(st.first, d); st.last = st.last == null ? d : Math.max(st.last, d); } });
    });
    return st;
  }

  function runChecks(model) {
    var out = [];
    function add(sev, p, e, msg, col) { out.push({ sev: sev, col: col || '', project: p.code || p.name, element: e.name, row: e.row, msg: msg }); }
    model.projects.forEach(function (p) {
      [{ row: p.row, name: p.name, ps: p.ps, pa: p.pa }].concat(p.elements).forEach(function (e) {
        if (isNum(e.ps) && isNum(e.pa) && e.pa < e.ps) add('error', p, e, 'Approval Date (' + fmtDate(e.pa) + ') is before Submission Date (' + fmtDate(e.ps) + ').', 'Review Date');
        else if (isNum(e.pa) && !isNum(e.ps)) add('warn', p, e, 'Approval Date is filled but the Submission Date is empty.', 'Submission Date');
        if (e.code && !/^[ABCD]$/.test(e.code)) add('warn', p, e, 'SAR code "' + e.code + '" is not A, B, C or D.', 'Code');
        if (e.strPs) add('info', p, e, 'Submission Date contains text, not a date.', 'Submission Date');
      });
      p.elements.forEach(function (e) { if (!isNum(e.ps) && !isNum(e.pa)) add('info', p, e, 'No Submission / Approval dates entered yet.', 'Submission Date'); });
      if (!p.elements.length && !isNum(p.ps) && !isNum(p.pa)) add('info', p, { name: p.name, row: p.row }, 'Project has no dates and no element rows.', 'Submission Date');
    });
    // overdue dates = the red cells of the date colour coding: the planned date is already behind the data date and the step is not done
    var cut = model.meta.cut, DONE_SUB = { 'Submitted': 1, 'Under Review': 1, 'Approved': 1 };
    if (isNum(cut)) model.projects.forEach(function (p) {
      p.elements.forEach(function (e) {
        if (!e.subst) return;
        if (isNum(e.ps) && e.ps < cut && !DONE_SUB[e.subst]) add('late', p, e, 'Submission overdue by ' + (cut - e.ps) + ' day' + (cut - e.ps === 1 ? '' : 's') + ': planned ' + fmtDate(e.ps) + ', status "' + e.subst + '".', 'Submission Date');
        if (isNum(e.pa) && e.pa < cut && e.subst !== 'Approved') add('late', p, e, 'Review / approval overdue by ' + (cut - e.pa) + ' day' + (cut - e.pa === 1 ? '' : 's') + ': planned ' + fmtDate(e.pa) + ', status "' + e.subst + '".', 'Review Date');
      });
    });
    // other columns
    model.projects.forEach(function (p) {
      p.elements.forEach(function (e) {
        if (!e.subst && (isNum(e.ps) || isNum(e.pa))) add('warn', p, e, 'Status is empty although the row has dates.', 'Status');
        if (DONE_SUB[e.subst] && !String(e.rev || '').trim()) add('warn', p, e, 'Status is "' + e.subst + '" but the Submittal No is empty.', 'Submittal No');
        if (!isFinite(e.pri)) add('info', p, e, 'Priority is empty.', 'Priority');
      });
    });
    var rank = { late: 0, error: 1, warn: 2, info: 3 };
    out.sort(function (a, b) { return rank[a.sev] - rank[b.sev] || a.row - b.row; });
    return out;
  }

  /* ---------- Gantt line items ---------- */
  /* End of a project's bar: its last approval, or (while approvals are still empty) the last submission of the lines shown. */
  function lastOf(els, pa) {
    var all = [pa]; els.forEach(function (e) { all.push(e.ps, e.pa); });
    all = all.filter(isNum); return all.length ? Math.max.apply(null, all) : pa;
  }

  function buildItems(model, o) {
    o = o || {};
    var cut = model.meta.cut, items = [], pi = 0, pass = o.filter || function () { return true; };
    // optional ordering: projects by their priority, and the submittals inside a project by theirs (stable: ties keep the Tracker order)
    function byPri(list, key) { return list.map(function (x, i) { return { x: x, i: i }; }).sort(function (a, b) { var pa = key(a.x), pb = key(b.x); return pa === pb ? a.i - b.i : pa < pb ? -1 : 1; }).map(function (z) { return z.x; }); }
    var projects = o.sort ? byPri(model.projects, function (p) { return p.pri; }) : model.projects;
    projects.forEach(function (p) {
      var els = p.elements.filter(function (e) { return pass(p, e); });
      if (o.sort) els = byPri(els, function (e) { return e.pri; });
      if (!els.length && !pass(p, null)) return;
      pi++;
      // when filtering, the project bar covers just the lines shown
      var ps = p.eps, pa = p.epa;
      if (els.length !== p.elements.length) {
        var a = els.map(function (e) { return e.ps; }).filter(isNum), b = els.map(function (e) { return e.pa; }).filter(isNum);
        ps = a.length ? Math.min.apply(null, a) : null; pa = b.length ? Math.max.apply(null, b) : null;
      }
      items.push({ kind: 'project', lvl: 0, id: String(pi), label: (p.code && p.code !== '-' ? p.code + ' — ' : '') + p.name, project: p, ps: ps, pa: pa, code: p.sar || '', status: '', ms: [], segs: segsOf(ps, lastOf(els, pa), cut), notes: p.notes, trow: p.row, tgt: p.tgt, kids: els.length, rev: p.rev || '', pri: p.pri });
      els.forEach(function (e, ei) {
        items.push({ kind: 'element', lvl: 1, id: pi + '.' + (ei + 1), label: e.name, project: p, element: e, ps: e.ps, pa: e.pa, code: e.code || '', status: e.status, ms: milestones(e.ps, e.pa, e.code, cut), segs: [], notes: e.notes, trow: e.row, tgt: e.tgt, rev: e.rev || '', pri: e.pri });
      });
    });
    return items;
  }

  /* ---------- revised schedule overlay ----------
   * Applies a revised submission schedule (js/revised.js) on top of the tracker: each schedule line is matched to the element of the
   * same name, its Submission Date is replaced, and the Approval Date is kept when it still follows the new submission, otherwise
   * assumed (submission + review days). Returns what changed; model.edits lists the Tracker cells to write into the workbook. */
  function norm2(x) { return String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function candidates(name) { // "ZRL 3+700 & 3+750" -> ["zrl 3+700", "zrl 3+750"]
    var n = norm2(name).replace(/\s*\(.*$/, ''), parts = n.split(/\s*&\s*/), prefix = (/^([a-z]+)\s/.exec(parts[0]) || [])[1] || '';
    return parts.map(function (p) { return /^[a-z]+\s/.test(p) || !prefix ? p : prefix + ' ' + p; });
  }
  function isoSerial(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? dateToSerial(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : null; }
  function applyRevised(model, rev) {
    var out = { changes: [], unmatched: [], edits: [] }, byEl = [], seen = {};
    model.projects.forEach(function (p) { p.elements.forEach(function (e) { byEl.push({ p: p, e: e, cands: candidates(e.name) }); }); });
    var g = model.layout.g;
    rev.items.forEach(function (it) {
      var key = norm2(it.name), hit = byEl.filter(function (x) { return x.cands.indexOf(key) >= 0; })[0];
      if (!hit) { out.unmatched.push(it); return; }
      var e = hit.e, newPs = isoSerial(it.actual || it.sub), oldPs = e.ps, oldPa = e.pa, prior = out.changes.filter(function (c) { return c.row === e.row; })[0];
      if (prior) newPs = Math.min(newPs, prior.newPs); // one tracker row covering several culverts (e.g. "ZRL 3+700 & 3+750")
      // Approval Date: never assumed — the design department adds it. A date already in the workbook is kept while it still follows the new submission.
      var keep = isNum(oldPa) && oldPa >= newPs, newPa = keep ? oldPa : null;
      e.ps = newPs; e.pa = newPa; e.strPs = false;
      e.rev = { sr: it.sr, rev: it.rev, status: it.status, critical: it.critical || it.remark || '', method: it.method };
      var rec = { sr: String(it.sr), name: it.name, element: e.name, project: hit.p.code || hit.p.name, row: e.row, rev: it.rev, status: it.status, critical: it.critical || it.remark || '', method: it.method,
        oldPs: prior ? prior.oldPs : oldPs, newPs: newPs, oldPa: prior ? prior.oldPa : oldPa, newPa: newPa, paKept: keep, paNone: newPa == null };
      if (prior) { rec.sr = prior.sr + ', ' + it.sr; rec.name = prior.name + ' + ' + it.name; }
      out.changes = out.changes.filter(function (c) { return c.row !== e.row; });
      out.changes.push(rec);
    });
    out.changes.forEach(function (c) {
      out.edits.push({ row: c.row, col: g.ps, value: c.newPs }, { row: c.row, col: g.pa, value: c.newPa });
    });
    out.changes.sort(function (a, b) { return parseInt(a.sr, 10) - parseInt(b.sr, 10); });
    model.revised = out;
    return out;
  }

  /* Date range of the chart: every bar date and the data date. */
  function chartRange(items, cut) {
    var lo = cut, hi = cut;
    items.forEach(function (it) { it.ms.forEach(function (g) { lo = Math.min(lo, g.d); hi = Math.max(hi, g.d); }); it.segs.forEach(function (g) { lo = Math.min(lo, g.s); hi = Math.max(hi, g.e); }); });
    return [lo, hi];
  }

  return {
    EPOCH: EPOCH, isNum: isNum, isFinite_: function (v) { return typeof v === 'number' && isFinite(v); }, numToCol: numToCol, colToNum: colToNum, fmtDate: fmtDate, serialToDate: serialToDate, dateToSerial: dateToSerial, norm: norm,
    readWorkbook: readWorkbook, recalc: recalc, applyRevised: applyRevised, applyManual: applyManual, manualKey: manualKey, buildItems: buildItems, chartRange: chartRange, statusOf: statusOf, SUBMITTAL: SUBMITTAL, milestones: milestones,
    parseSheet: parseSheet, parseSharedStrings: parseSharedStrings, locateSheets: locateSheets, readText: readText, unesc: unesc
  };
});
