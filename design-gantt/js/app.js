/* Design Gantt — the page: load the tracker, preview the chart, download the workbook with the Gantt sheet added. */
(function () {
  'use strict';
  var M = window.Model, X = window.XlsxGantt;
  var $ = function (id) { return document.getElementById(id); };
  var HC = { 'Not Submitted': '#e57373', 'Partialy Submitted': '#f5a300', 'Submitted': '#00778b', 'Under Review': '#1e6fd9', 'Approved': '#2e7d32', 'No status': '#b0bec5' }; // submittal status colours
  var CODE = { A: '#2e7d32', B: '#6aa84f', C: '#e69a00', D: '#c62828' };
  var PPD = { day: 18, week: 4.6, month: 1.3 }; // pixels per day of the on-screen chart

  var S = { manual: loadManual(), col: '', alertDays: 14, sortPri: true, buf: null, name: '', model: null, scale: 'week', status: {}, project: '', q: '', collapsed: {}, sev: { late: true, error: true, warn: true, info: false } };

  function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function iso(n) { return M.serialToDate(n).toISOString().slice(0, 10); }
  function fromIso(s) { var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return p ? M.dateToSerial(new Date(Date.UTC(+p[1], +p[2] - 1, +p[3]))) : null; }
  function pct(v) { return v == null ? '–' : Math.round(v * 100) + '%'; }

  /* ---------- loading ---------- */
  /* dates / status typed on the site: kept in this browser, written into the downloaded workbook (the online workbook is not changed) */
  function loadManual() { try { return JSON.parse(localStorage.getItem('dg.manual') || '{}') || {}; } catch (e) { return {}; } }
  function saveManual() { try { localStorage.setItem('dg.manual', JSON.stringify(S.manual)); } catch (e) { /* private mode: edits last for this visit only */ } }
  function isoOf(d) { return M.isNum(d) ? iso(d) : ''; }
  function serialOf(v) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? M.dateToSerial(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))) : null; }
  async function rebuild() { S.model = await buildModel(S.model.meta.cut); render(); }
  function elementByRow(row) { var hit = null; S.model.projects.forEach(function (p) { p.elements.forEach(function (e) { if (e.row === row) hit = e; }); }); return hit; }
  function openEditor(ix, anchor) { var it = $('gantt')._items[ix]; if (it && it.kind === 'element') openEditorFor(it.element, it.label, anchor); }
  function openEditorFor(e, label, anchor) {
    var ed = $('editor'), key = M.manualKey(e), has = !!S.manual[key];
    ed.dataset.key = key; ed.dataset.row = e.row;
    $('edTitle').textContent = label;
    $('edPs').value = isoOf(e.ps); $('edPa').value = isoOf(e.pa);
    $('edSt').innerHTML = '<option value="">(no status)</option>' + M.SUBMITTAL.map(function (s) { return '<option' + (s === e.subst ? ' selected' : '') + '>' + s + '</option>'; }).join('');
    $('edReset').hidden = !has;
    $('edNote').textContent = has ? 'Edited on this site — the online workbook still has the old value.' : '';
    $('edPa').dataset.touched = '';
    ed.hidden = false;
    var r = anchor.getBoundingClientRect(), w = ed.offsetWidth, hh = ed.offsetHeight;
    ed.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    ed.style.top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - hh - 8)) + 'px';
    $('edPs').focus();
  }
  async function saveEditor() {
    var ed = $('editor'), key = ed.dataset.key, e = elementByRow(+ed.dataset.row);
    if (!e) return;
    var prev = S.manual[key], base = prev ? prev.base : { ps: M.isNum(e.ps) ? e.ps : null, pa: M.isNum(e.pa) ? e.pa : null, st: e.subst || '' };
    var ps = serialOf($('edPs').value), pa = serialOf($('edPa').value);
    if (M.isNum(ps) && M.isNum(pa) && pa < ps) { $('edNote').textContent = 'The review date is before the submission date.'; return; }
    S.manual[key] = { ps: ps, pa: pa, st: $('edSt').value, base: base, at: new Date().toISOString() };
    saveManual(); ed.hidden = true; await rebuild();
  }
  async function resetEditor() { delete S.manual[$('editor').dataset.key]; saveManual(); $('editor').hidden = true; await rebuild(); }
  function editedNote() {
    var n = S.model && S.model.manual ? S.model.manual.applied.length : 0, st = S.model && S.model.manual ? S.model.manual.stale.length : 0;
    var el = $('editNote'); el.hidden = !(n || st);
    el.innerHTML = (n ? '✎ ' + n + ' line' + (n === 1 ? '' : 's') + ' edited on this site <small>(included in the downloaded workbook)</small> ' : '') + (st ? '<small>· ' + st + ' dropped because the online workbook changed</small> ' : '') + (n ? '<button class="link" id="edClear" type="button">clear my edits</button>' : '');
    var c = $('edClear'); if (c) c.onclick = async function () { S.manual = {}; saveManual(); await rebuild(); };
  }

  function showError(msg) { var e = $('error'); e.textContent = msg; e.hidden = !msg; }

  async function loadFile(file, o) {
    showError('');
    try {
      if (!/\.xls[xm]$/i.test(file.name)) throw new Error('Please choose an Excel .xlsx workbook (this one is "' + file.name + '").');
      var buf = await file.arrayBuffer();
      S.buf = buf; S.name = file.name; S.useRevised = !!(o && o.revised);
      var model = await buildModel(null);
      S.model = model; S.collapsed = {}; S.status = {}; S.project = ''; S.q = '';
      $('fileName').textContent = file.name;
      $('dataDate').value = iso(model.meta.cut);
      $('drop').hidden = true; $('app').hidden = false; $('topActions').hidden = false;
      fillProjects(); render();
    } catch (err) {
      showError(err && err.message ? err.message : String(err));
      console.error(err);
    }
  }

  /* Read the workbook, lay the revised schedule over it (if switched on) and set the data date (today unless given). */
  async function buildModel(cut) {
    var zip = await JSZip.loadAsync(S.buf);
    var model = await M.readWorkbook(zip);
    if (!model.projects.length) throw new Error('The tracker sheet was found but no project rows were read. Check that the project rows have the Programme cell filled.');
    if (S.useRevised && window.REVISED) M.applyRevised(model, window.REVISED);
    M.applyManual(model, S.manual);
    var now = new Date();
    M.recalc(model, cut != null ? cut : M.dateToSerial(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))));
    return model;
  }

  function renderRevised() {
    var R = window.REVISED, box = $('revised');
    if (!R) { box.hidden = true; return; }
    box.hidden = false;
    $('revUse').checked = !!S.useRevised;
    var rv = S.model.revised, f = M.fmtDate;
    $('revTitle').textContent = R.title + ' — issued ' + f(M.dateToSerial(new Date(R.issued + 'T00:00:00Z')));
    if (!S.useRevised || !rv) { $('revBody').innerHTML = '<p class="hint">Switched off: the chart uses the dates in the workbook only.</p>'; return; }
    var rows = rv.changes.map(function (c) {
      var chg = M.isNum(c.oldPs) && c.oldPs === c.newPs ? 'same' : (M.isNum(c.oldPs) ? f(c.oldPs) + ' → ' : 'was empty → ');
      return '<tr><td>' + c.sr + '</td><td><b>' + h(c.name) + '</b>' + (c.element !== c.name ? '<br><small>' + h(c.element) + '</small>' : '') + '</td><td>' + h(c.rev) + '</td><td>' + (chg === 'same' ? f(c.newPs) + ' <small>(unchanged)</small>' : '<small>' + chg + '</small><b>' + f(c.newPs) + '</b>') + '</td><td>' + (c.paNone ? '<small>added by the design department</small>' : f(c.newPa) + ' <small>(kept from workbook)</small>') + '</td><td>' + h(c.status) + '</td><td>' + h([c.method === 'Open Cut' ? '' : c.method, c.critical].filter(Boolean).join(' · ')) + '</td></tr>';
    }).join('');
    $('revBody').innerHTML = '<p class="hint">' + rv.changes.length + ' of ' + R.items.length + ' culverts matched to a Tracker row' + (rv.unmatched.length ? '; <b style="color:#c62828">not found: ' + rv.unmatched.map(function (u) { return h(u.name); }).join(', ') + '</b>' : '') +
      '. Submission dates come from the schedule; the Approval Date is not assumed — the design department adds it after reviewing the report. The downloaded workbook has these dates written into the Tracker sheet.</p>' +
      '<div class="table-wrap" style="max-height:260px"><table class="checks"><thead><tr><th>Sr</th><th>Culvert</th><th>Rev</th><th>Submission Date</th><th>Approval Date</th><th>Status</th><th>Method / critical item</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function fillProjects() {
    var sel = $('fProject');
    sel.innerHTML = '<option value="">All projects</option>' + S.model.projects.map(function (p, i) {
      return '<option value="' + i + '">' + h((p.code ? p.code + ' — ' : '') + p.name) + '</option>';
    }).join('');
    $('fStatus').innerHTML = Object.keys(HC).map(function (k) { return '<button type="button" class="chip" data-st="' + k + '"><i style="background:' + HC[k] + '"></i>' + k + '</button>'; }).join('');
    $('cFilter').innerHTML = [['late', 'Overdue'], ['error', 'Errors'], ['warn', 'Warnings'], ['info', 'Notes']].map(function (x) { return '<button type="button" class="chip" data-sev="' + x[0] + '">' + x[1] + '</button>'; }).join('');
  }

  /* ---------- rendering ---------- */
  function render() {
    renderKpis(); renderLegend(); renderGantt(); renderChecks(); renderRules(); renderRevised(); editedNote();
  }

  function renderKpis() {
    var st = S.model.stats, m = S.model.meta, tot = st.elements;
    var stack = Object.keys(HC).map(function (k) { return '<i title="' + k + ' ' + st.counts[k] + '" style="width:' + (tot ? st.counts[k] / tot * 100 : 0) + '%;background:' + HC[k] + '"></i>'; }).join('');
    $('kpis').innerHTML =
      kpi('Projects / elements', st.projects + ' / ' + st.elements, 'lines in the chart', '#3d3935') +
      kpi('Approved', st.counts['Approved'], 'submittal approved', HC['Approved']) +
      kpi('Under review', st.counts['Under Review'], 'with SAR now', HC['Under Review']) +
      kpi('Submitted / partial', (st.counts['Submitted'] || 0) + (st.counts['Partialy Submitted'] || 0), 'sent, not yet in review', HC['Submitted']) +
      kpi('Not submitted', st.counts['Not Submitted'], 'still to be sent', HC['Not Submitted']) +
      kpi('SAR codes', ['A', 'B', 'C', 'D'].map(function (k) { return '<b style="color:' + CODE[k] + '">' + k + '</b> ' + st.codes[k]; }).join(' · '), st.codes.none + ' elements without a code', '#00778b').replace('class="v"', 'class="v" style="font-size:20px"') +
      kpi('Programme span', st.first ? M.fmtDate(st.first) : '–', st.last ? 'to ' + M.fmtDate(st.last) : 'no dates', '#00778b') +
      '<div class="kpi wide"><div class="l">Elements by submittal status · data date ' + M.fmtDate(m.cut) + '</div><div class="stack">' + stack + '</div><div class="s" style="margin-top:6px">' +
      Object.keys(HC).map(function (k) { return '<span style="margin-right:12px"><b style="color:' + HC[k] + '">●</b> ' + k + ' ' + st.counts[k] + '</span>'; }).join('') + '</div></div>';
  }
  function kpi(l, v, s, c) { return '<div class="kpi" style="border-top-color:' + c + '"><div class="l">' + l + '</div><div class="v" style="color:' + c + '">' + v + '</div><div class="s">' + s + '</div></div>'; }

  function renderLegend() {
    var l = [['<i class="ms sub"></i>', 'Submission (actual)'], ['<i class="ms sub hollow"></i>', 'Submission (forecast)'], ['<i class="ms app"></i>', 'Approval (actual)'], ['<i class="ms app hollow"></i>', 'Approval (forecast)'],
      ['<i class="dd"></i>', 'Data date']];
    $('legend').innerHTML = l.map(function (x) { return '<span>' + x[0] + x[1] + '</span>'; }).join('');
  }

  function passFilter(p, e) {
    var pi = S.model.projects.indexOf(p);
    if (S.project !== '' && +S.project !== pi) return false;
    var anyStatus = Object.keys(S.status).some(function (k) { return S.status[k]; });
    var q = S.q.trim().toLowerCase();
    if (!e) return !anyStatus && !q;
    if (anyStatus && !S.status[e.status]) return false;
    if (q && (e.name + ' ' + p.name + ' ' + p.code).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }

  function renderGantt() {
    var m = S.model, items = M.buildItems(m, { filter: passFilter, sort: S.sortPri }), box = $('gantt');
    if (!items.length) { box.innerHTML = '<div class="g-empty">Nothing matches the filters.</div>'; $('rowHint').textContent = ''; return; }
    var ax = X.layout(items, m.meta.cut, S.scale), ppd = PPD[S.scale], x0 = ax.startOf(0), i;
    var totalW = (ax.endOf(ax.n - 1) + 1 - x0) * ppd;
    function X_(d) { return (d - x0) * ppd; }
    var hasKids = {};
    items.forEach(function (it, ix) { var nx = items[ix + 1]; if (nx && nx.lvl > it.lvl) hasKids[it.id] = true; });
    function hidden(it) { var parts = it.id.split('.'); for (var n = 1; n < parts.length; n++) if (S.collapsed[parts.slice(0, n).join('.')]) return true; return false; }

    var months = ax.groups.map(function (g) { var w = (ax.endOf(g.to) + 1 - ax.startOf(g.from)) * ppd; return '<div style="width:' + w + 'px">' + h(g.label) + '</div>'; }).join('');
    var units = '';
    for (i = 0; i < ax.n; i++) units += '<div style="width:' + (ax.endOf(i) + 1 - ax.startOf(i)) * ppd + 'px">' + (S.scale === 'day' || ppd * (ax.endOf(i) - ax.startOf(i) + 1) >= 14 ? ax.subLabel(i) : '') + '</div>';
    var out = ['<div class="g-head"><div class="g-left"><span>Project / element</span><span>Status</span><span>Pri</span><span>Sub#</span><span>Submit</span><span>Appr.</span><span>Target</span></div>' +
      '<div class="g-time" style="width:' + totalW + 'px"><div class="g-months">' + months + '</div><div class="g-units">' + units + '</div></div></div>'];

    var grid = ax.groups.map(function (g) { return '<i style="position:absolute;top:0;bottom:0;left:' + X_(ax.startOf(g.from)) + 'px;border-left:1px solid #dfe5e8"></i>'; }).join('');
    var shown = 0;
    items.forEach(function (it, ix) {
      if (hidden(it)) return;
      shown++;
      var cls = it.kind === 'project' ? 'p' : 'e', bars = '';
      it.segs.forEach(function (g) {
        bars += '<div class="g-bar b-p b-' + g.t + '" data-i="' + ix + '" style="left:' + X_(g.s) + 'px;width:' + Math.max(5, (g.e - g.s + 1) * ppd) + 'px;top:8px;height:14px"></div>';
      });
      it.ms.forEach(function (g) {
        var x = X_(g.d) + ppd / 2, top = it.kind === 'project' ? 9 : 8;
        bars += '<div class="ms ' + g.t + (g.actual ? '' : ' hollow') + '" data-i="' + ix + '" style="left:' + (x - 8) + 'px;top:' + top + 'px"></div>';
      });
      function dcell(d, isApp) {
        if (!M.isNum(d)) return '<div class="g-cell' + (it.kind === 'element' ? ' edt' : '') + '"' + (it.kind === 'element' ? ' data-edit="' + ix + '" title="Click to add a date / edit the status"' : '') + '></div>';
        var tone = '';
        if (it.kind === 'element' && it.status) {
          var done = isApp ? it.status === 'Approved' : (it.status === 'Submitted' || it.status === 'Under Review' || it.status === 'Approved'), cut = S.model.meta.cut, w = S.alertDays;
          tone = done ? 'done' : d < cut ? 'over' : d <= cut + Math.round(w / 2) ? 'soon' : d <= cut + w ? 'near' : 'later';
        }
        return '<div class="g-cell' + (tone ? ' dt ' + tone : '') + (it.kind === 'element' ? ' edt' : '') + '"' + (it.kind === 'element' ? ' data-edit="' + ix + '" title="Click to edit the dates / status"' : '') + '>' + M.fmtDate(d).slice(0, 6) + '</div>';
      }
      var pill = it.status ? '<span class="pill"' + (it.kind === 'element' ? ' data-edit="' + ix + '" title="Click to edit"' : '') + ' style="background:' + HC[it.status] + (it.status === 'Not Submitted' ? ';color:#8a1c1c' : it.status === 'Partialy Submitted' ? ';color:#3d2a00' : '') + '">' + it.status + '</span>' : '<span></span>';
      var tog = hasKids[it.id] ? '<button class="toggle" type="button" data-id="' + it.id + '" aria-label="Collapse or expand">' + (S.collapsed[it.id] ? '▸' : '▾') + '</button>' : '';
      out.push('<div class="g-row ' + cls + '" style="height:30px" data-i="' + ix + '"><div class="g-left" style="padding-left:' + it.lvl * 14 + 'px">' +
        '<div class="g-name"><div class="t">' + tog + '<span title="' + h(it.label) + '">' + h(it.label) + '</span></div></div>' + pill +
        '<div class="g-cell">' + (M.isFinite_(it.pri) ? it.pri : '') + '</div><div class="g-cell">' + h(it.rev || '') + '</div>' + dcell(it.ps, false) + dcell(it.pa, true) + dcell(it.tgt, true) + '</div>' +
        '<div class="g-plot" style="width:' + totalW + 'px"><div class="g-grid"></div>' + grid + bars + '</div></div>');
    });
    box.innerHTML = out.join('');
    // data-date line spans all rows (absolute, inside the timeline column area)
    var dd = document.createElement('div'); dd.className = 'g-dd';
    var left = parseFloat(getComputedStyle(box).getPropertyValue('--lw')) || 430;
    dd.style.left = (left + X_(m.meta.cut) + ppd / 2) + 'px'; dd.innerHTML = '<span>Data date ' + M.fmtDate(m.meta.cut) + '</span>';
    box.appendChild(dd);
    box._items = items;
    $('rowHint').textContent = shown + ' of ' + items.length + ' lines shown · hover a bar for the dates · ' + (S.scale === 'day' ? 'daily' : S.scale === 'week' ? 'weekly' : 'monthly') + ' scale';
  }

  var CHECK_COLS = ['Submission Date', 'Review Date', 'Status', 'Code', 'Priority', 'Submittal No'];
  function renderChecks() {
    var all = S.model.checks, n = all.filter(function (k) { return k.sev !== 'info'; }).length;
    $('checkCount').textContent = n ? n : '';
    Array.prototype.forEach.call(document.querySelectorAll('#cFilter .chip'), function (b) { b.classList.toggle('on', !!S.sev[b.dataset.sev]); });
    var bySev = all.filter(function (k) { return S.sev[k.sev]; });
    // one option per column the problem sits in (counts follow the severity chips above)
    $('cCols').innerHTML = '<span class="cap">Column</span>' + [''].concat(CHECK_COLS).map(function (c) {
      var cnt = c ? bySev.filter(function (k) { return k.col === c; }).length : bySev.length;
      return '<button type="button" class="chip' + (S.col === c ? ' on' : '') + (cnt ? '' : ' zero') + '" data-col="' + h(c) + '">' + (c || 'All columns') + ' <b>' + cnt + '</b></button>';
    }).join('');
    var rows = bySev.filter(function (k) { return !S.col || k.col === S.col; });
    $('checksTable').innerHTML = '<thead><tr><th></th><th>Column</th><th>Project</th><th>Element</th><th>Row</th><th>Finding</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (k) {
        return '<tr><td><span class="sev ' + k.sev + '">' + (k.sev === 'late' ? 'OVERDUE' : k.sev === 'error' ? 'ERROR' : k.sev === 'warn' ? 'WARN' : 'NOTE') + '</span></td><td><span class="coltag">' + h(k.col || '') + '</span></td><td>' + h(k.project) + '</td><td>' + h(k.element) + '</td><td>' + k.row + '</td><td>' + h(k.msg) + '</td><td>' + (elementByRow(k.row) ? '<button class="chip edit" type="button" data-erow="' + k.row + '" title="Edit the dates / status of this line">✎ Edit</button>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="7" style="padding:18px;color:#78909c">Nothing to report for this selection.</td></tr>') + '</tbody>';
  }

  function renderRules() {
    var m = S.model.meta;
    $('rules').innerHTML =
      '<li>Only the <b>Submission Date</b> and <b>Approval Date</b> columns are used. Each is either an actual or a forecast date: up to the data date it is actual, after it it is forecast.</li>' +
      '<li><b>Submittal status</b> is the one typed in the Tracker\u2019s <b>Status</b> column (Not Submitted, Partialy Submitted, Submitted, Under Review, Approved), colour coded. A milestone is solid when its date is on or before the data date, hollow after it.</li>' +
      '<li>A project shows the dates typed on its own row; if there are none, the span from its first submission to its last approval.</li>' +
      '<li>Data date used: <b>' + M.fmtDate(m.cut) + '</b> (workbook says ' + M.fmtDate(m.workbookDataDate) + '). Change it above to see the position on another date.</li>';
  }

  /* ---------- tooltip ---------- */
  function tipText(it) {
    var f = M.fmtDate, L = ['<b>' + h(it.label) + '</b>', (it.status ? 'Status: ' + it.status : 'Project') + (M.isNum(it.ps) && M.isNum(it.pa) ? ' · ' + (it.pa - it.ps) + ' days' : '')];
    L.push('Submission date: ' + (f(it.ps) || '–') + (M.isNum(it.ps) ? (it.ps <= S.model.meta.cut ? ' (actual)' : ' (forecast)') : ''));
    L.push('Target date: ' + (f(it.tgt) || '–'));
    L.push('Approval date: ' + (f(it.pa) || '–') + (M.isNum(it.pa) ? (it.pa <= S.model.meta.cut ? ' (actual)' : ' (forecast)') : ''));
    L.push('Priority: ' + (M.isFinite_(it.pri) ? it.pri : '–') + (it.rev ? ' · Submittal No ' + it.rev : ''));
    L.push('SAR code: ' + (it.code || 'none yet'));
    if (it.notes) L.push('“' + it.notes.replace(/\s+/g, ' ').slice(0, 160) + '”');
    return L.join('\n');
  }
  function wireTip() {
    var tip = $('tip'), box = $('gantt');
    function move(ev) { tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 10, ev.clientX + 14) + 'px'; tip.style.top = Math.min(window.innerHeight - tip.offsetHeight - 10, ev.clientY + 16) + 'px'; }
    box.addEventListener('mousemove', function (ev) {
      var el = ev.target.closest && ev.target.closest('.g-bar,.g-code,.g-name');
      var row = ev.target.closest && ev.target.closest('.g-row');
      var tgt = el || row;
      if (!tgt || !box._items) { tip.hidden = true; return; }
      var ix = (tgt.dataset.i != null ? tgt : row).dataset.i;
      if (ix == null) { tip.hidden = true; return; }
      tip.innerHTML = tipText(box._items[+ix]).split('\n').map(function (l) { return '<div>' + (l.indexOf('<b>') === 0 ? l : h(l)) + '</div>'; }).join('');
      tip.hidden = false; move(ev);
    });
    box.addEventListener('mouseleave', function () { tip.hidden = true; });
    box.addEventListener('click', function (ev) {
      var ed = ev.target.closest('[data-edit]');
      if (ed) { openEditor(+ed.dataset.edit, ed); return; }
      var t = ev.target.closest('.toggle'); if (!t) return;
      S.collapsed[t.dataset.id] = !S.collapsed[t.dataset.id]; renderGantt();
    });
  }

  /* ---------- download ---------- */
  async function download() {
    var btn = $('btnDownload'), old = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Building…';
    try {
      var zip = await JSZip.loadAsync(S.buf);
      var r = await X.build(zip, S.model, { scale: S.scale, sourceName: S.name });
      var blob = new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); var dn = new Date(), stamp = dn.getFullYear() + '-' + ('0' + (dn.getMonth() + 1)).slice(-2) + '-' + ('0' + dn.getDate()).slice(-2);
      // base name without an earlier export's suffixes (…_Gantt, _LATEST, an old date), then today's date: SAR_ESS_Design_Submission_Tracker_2026-12-07.xlsx
      a.download = S.name.replace(/\.xls[xm]$/i, '').replace(/([_\- ]+(Gantt|LATEST|\d{4}-\d{2}-\d{2}|\d{1,2}[-_ ][A-Za-z]{3}[-_ ]\d{2,4}))+$/i, '') + '_' + stamp + '.xlsx';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    } catch (err) { showError('Could not build the workbook: ' + (err && err.message ? err.message : err)); $('drop').hidden = false; console.error(err); }
    btn.disabled = false; btn.innerHTML = old;
  }

  /* ---------- wiring ---------- */
  function init() {
    var file = $('file'), box = $('dropBox');
    box.addEventListener('click', function () { file.click(); });
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
    file.addEventListener('change', function () { if (file.files[0]) loadFile(file.files[0]); file.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); box.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); box.classList.remove('over'); }); });
    document.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
    $('btnChange').addEventListener('click', function () { $('drop').hidden = false; $('app').hidden = true; $('topActions').hidden = true; });
    $('checksTable').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-erow]'); if (!b) return;
      var e = elementByRow(+b.dataset.erow); if (e) openEditorFor(e, e.name, b);
    });
    $('btnDownload').addEventListener('click', download);
    $('edSave').addEventListener('click', saveEditor); $('edReset').addEventListener('click', resetEditor);
    $('edCancel').addEventListener('click', function () { $('editor').hidden = true; });
    $('edPs').addEventListener('change', function () { // a new submission date suggests the review date 7 days later (editable)
      var s = serialOf(this.value); if (M.isNum(s) && !$('edPa').dataset.touched) $('edPa').value = iso(s + 7);
    });
    $('edPa').addEventListener('input', function () { this.dataset.touched = '1'; });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') $('editor').hidden = true; if (ev.key === 'Enter' && !$('editor').hidden && ev.target.closest('#editor') && ev.target.tagName !== 'BUTTON') saveEditor(); });
    document.addEventListener('mousedown', function (ev) { var ed = $('editor'); if (!ed.hidden && !ev.target.closest('#editor') && !ev.target.closest('[data-edit]') && !ev.target.closest('[data-erow]')) ed.hidden = true; });
    $('btnPrint').addEventListener('click', function () { document.querySelector('[data-tab=gantt]').click(); window.print(); });

    function setCut(n) { if (n == null) return; M.recalc(S.model, n); $('dataDate').value = iso(n); render(); }
    $('alertDays').addEventListener('change', function () { var n = parseInt(this.value, 10); S.alertDays = isFinite(n) && n > 0 ? n : 14; this.value = S.alertDays; render(); });
    $('dataDate').addEventListener('change', function () { setCut(fromIso(this.value)); });
    $('ddBook').addEventListener('click', function () { if (S.model.meta.workbookDataDate != null) setCut(S.model.meta.workbookDataDate); });
    $('ddToday').addEventListener('click', function () { setCut(M.dateToSerial(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())))); });
    Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (b) {
      b.addEventListener('click', function () {
        S.scale = b.dataset.scale;
        Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (x) { x.classList.toggle('on', x === b); });
        renderGantt();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () {
        Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x === t); });
        ['gantt', 'checks', 'about'].forEach(function (n) { $('tab-' + n).hidden = n !== t.dataset.tab; });
      });
    });
    $('fProject').addEventListener('change', function () { S.project = this.value; renderGantt(); });
    $('fSearch').addEventListener('input', function () { S.q = this.value; renderGantt(); });
    $('fStatus').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      S.status[b.dataset.st] = !S.status[b.dataset.st]; b.classList.toggle('on', S.status[b.dataset.st]); renderGantt();
    });
    $('cFilter').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      S.sev[b.dataset.sev] = !S.sev[b.dataset.sev]; renderChecks();
    });
    $('cCols').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      S.col = b.dataset.col; renderChecks();
    });
    $('fSort').addEventListener('click', function () { S.sortPri = !S.sortPri; this.classList.toggle('on', S.sortPri); S.collapsed = {}; renderGantt(); });
    $('fSort').classList.toggle('on', S.sortPri);
    $('btnCollapse').addEventListener('click', function () {
      var items = $('gantt')._items || []; S.collapsed = {};
      items.forEach(function (it, ix) { var nx = items[ix + 1]; if (nx && nx.lvl > it.lvl && it.lvl === 0) S.collapsed[it.id] = true; });
      renderGantt();
    });
    $('btnExpand').addEventListener('click', function () { S.collapsed = {}; renderGantt(); });
    $('revUse').addEventListener('change', async function () {
      S.useRevised = this.checked;
      try { S.model = await buildModel(S.model.meta.cut); S.collapsed = {}; $('dataDate').value = iso(S.model.meta.cut); render(); }
      catch (err) { showError(err.message || String(err)); }
    });
    wireTip();
  }
  init();
  // The site opens with the latest tracker already loaded. The newest file is the one the sync workflow keeps in the repository
  // (copied from the online SharePoint workbook every 15 minutes); latest.xlsx next to this page is the fallback.
  var LATEST = [
    'https://raw.githubusercontent.com/mostafaessam8-source/claude-fable-5-prompt/main/tracker-latest/SAR_ESS_Design_Submission_Tracker_LATEST_Gantt.xlsx',
    'latest.xlsx'
  ];
  var API_COMMITS = 'https://api.github.com/repos/mostafaessam8-source/claude-fable-5-prompt/commits?per_page=1&path=tracker-latest/SAR_ESS_Design_Submission_Tracker_LATEST_Gantt.xlsx';
  function ago(ms) { var m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; }
  // when the repository copy of the tracker was last changed by the sync (= when the online workbook last changed)
  async function syncStamp() {
    try {
      var r = await fetch(API_COMMITS, { cache: 'no-store' }); if (!r.ok) return '';
      var j = await r.json(), d = j[0] && j[0].commit && new Date(j[0].commit.committer.date);
      return d ? ' · online workbook last changed ' + d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' (' + ago(Date.now() - d) + ')' : '';
    } catch (e) { return ''; }
  }
  async function loadLatest(manual) {
    for (var i = 0; i < LATEST.length; i++) {
      try {
        var res = await fetch(LATEST[i] + (i === 0 ? '?t=' + Date.now() : ''), { cache: 'no-store' });
        if (!res.ok) continue;
        var blob = await res.blob(), same = manual && S.buf && blob.size === S.buf.byteLength;
        S.useRevised = false;
        await loadFile(new File([blob], 'SAR_ESS_Design_Submission_Tracker_LATEST.xlsx'), { revised: false });
        if (S.model) $('fileName').textContent = 'Latest tracker — synced from the online workbook (' + (i === 0 ? 'repository' : 'site copy') + ')' + await syncStamp() + (manual ? (same ? ' · already up to date' : ' · updated ✓') : '');
        return true;
      } catch (e) { /* try the next source; if none works the upload box stays */ }
    }
    return false;
  }
  loadLatest(false);
  $('btnRefresh').addEventListener('click', async function () {
    var b = this; b.disabled = true; b.textContent = 'Updating…';
    var ok = await loadLatest(true);
    if (!ok) showError('Could not reach the latest tracker right now. Check the connection and try again.');
    b.disabled = false; b.textContent = '↻ Update from online';
  });
  window.__designGantt = { S: S, loadFile: loadFile };
})();
