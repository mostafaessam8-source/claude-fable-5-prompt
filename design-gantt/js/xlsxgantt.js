/* Design Gantt — writes the Gantt chart sheet into the ORIGINAL workbook.
 *
 * The uploaded .xlsx is opened as a zip and only three things change: the "Gantt chart" worksheet part is replaced (or added),
 * styles.xml gets extra styles appended, and workbook.xml learns the print titles / active tab. Every other sheet, formula,
 * validation, conditional format and cached value is carried over byte for byte. The Gantt sheet itself is LIVE: formulas read the
 * Tracker, conditional formatting draws the bars.
 *
 *   XlsxGantt.build(zip, model, { scale: 'week'|'day'|'month', sourceName }) -> Promise<Uint8Array>
 *   XlsxGantt.layout(items, cut, scale) -> the time axis (shared with the on-screen chart)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./model.js'));
  else root.XlsxGantt = factory(root.Model);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  var isNum = M.isNum, numToCol = M.numToCol;

  /* ---------- palette (SAR brand: teal + warm black) ---------- */
  var C = {
    teal: '00778B', tealDark: '005A6A', tealSoft: 'DDF0F4', tealMid: '8CCAD6', black: '3D3935', grey: '9AA9B3', greyDark: '5F6B73',
    band: 'F1F3F4', bandEl: 'E4F1F4', line: 'D5DADD', grid: 'ECEFF1', gridMonth: 'B8C4CA', red: 'C62828', redSoft: 'FDECEA', amber: 'E69A00',
    amberSoft: 'FFF3D6', sub: '1E6FD9', subSoft: 'DCE9FB', app: 'EF6C00', appSoft: 'FDE9D6', plan: '5E35B1', planSoft: 'E8E1F5', white: 'FFFFFF', text: '263238', mute: '78909C'
  };
  var HEALTH = {
    'Completed': ['2E7D32', 'FFFFFF'], 'In Progress': ['1E6FD9', 'FFFFFF'], 'At Risk': ['F5A300', '3D2A00'],
    'Delayed': ['C62828', 'FFFFFF'], 'Not Started': ['B0BEC5', '37474F'], '-': ['ECEFF1', '78909C']
  };
  var CODE = { A: '2E7D32', B: '6AA84F', C: 'E69A00', D: 'C62828' };

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // characters XML 1.0 cannot carry
  function clean(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }

  /* ---------- time axis ---------- */
  function layout(items, cut, scale, pad) {
    var r = M.chartRange(items, cut), lo = r[0], hi = r[1], start, n, i;
    if (pad) { // room for dates to move in the live Excel chart
      var pl = scale === 'day' ? 14 : scale === 'month' ? 60 : 28, ph = scale === 'day' ? 28 : scale === 'month' ? 90 : 56;
      lo -= pl; hi += ph;
    }
    function dow(d) { return M.serialToDate(d).getUTCDay(); } // 0 = Sunday (Saudi working week starts Sunday)
    function ym(d) { var x = M.serialToDate(d); return x.getUTCFullYear() * 12 + x.getUTCMonth(); }
    function monthStart(d) { var x = M.serialToDate(d); return M.dateToSerial(new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1))); }
    var ax = { scale: scale, lo: lo, hi: hi };
    if (scale === 'day') {
      start = lo - 3; n = hi + 8 - start + 1;
      ax.unitOf = function (d) { return Math.floor(d - start); };
      ax.startOf = function (u) { return start + u; };
      ax.endOf = function (u) { return start + u; };
    } else if (scale === 'month') {
      var s0 = monthStart(lo), m0 = ym(s0), m1 = ym(hi) + 1;
      start = s0; n = m1 - m0 + 1;
      ax.unitOf = function (d) { return ym(d) - m0; };
      ax.startOf = function (u) { var t = m0 + u; return M.dateToSerial(new Date(Date.UTC(Math.floor(t / 12), t % 12, 1))); };
      ax.endOf = function (u) { return ax.startOf(u + 1) - 1; };
    } else {
      start = lo - 7 - dow(lo - 7); n = Math.ceil((hi + 15 - start) / 7) + 1;
      ax.unitOf = function (d) { return Math.floor((d - start) / 7); };
      ax.startOf = function (u) { return start + u * 7; };
      ax.endOf = function (u) { return start + u * 7 + 6; };
    }
    ax.n = n;
    ax.cutUnit = ax.unitOf(cut);
    // header groups: months (or years for the month scale)
    ax.groups = [];
    for (i = 0; i < n; i++) {
      var d0 = ax.startOf(i), dt = M.serialToDate(d0), key = scale === 'month' ? dt.getUTCFullYear() : dt.getUTCFullYear() * 12 + dt.getUTCMonth();
      var label = scale === 'month' ? String(dt.getUTCFullYear()) : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getUTCMonth()] + ' ' + dt.getUTCFullYear();
      var g = ax.groups[ax.groups.length - 1];
      if (g && g.key === key) g.to = i; else ax.groups.push({ key: key, from: i, to: i, label: label });
    }
    ax.subLabel = function (u) {
      var d = M.serialToDate(ax.startOf(u));
      return scale === 'month' ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] : d.getUTCDate();
    };
    ax.isMonthStart = function (u) { return u === 0 || ax.groups.some(function (g) { return g.from === u; }); };
    return ax;
  }

  /* ---------- style book: appends fonts / fills / borders / xfs to the workbook's styles.xml ---------- */
  function StyleBook(xml) {
    var self = this;
    function count(tag) { var m = new RegExp('<' + tag + '\\b[^>]*\\bcount="(\\d+)"').exec(xml); return m ? +m[1] : 0; }
    this.xml = xml;
    this.base = { fonts: count('fonts'), fills: count('fills'), borders: count('borders'), xfs: count('cellXfs'), dxfs: count('dxfs') };
    var maxFmt = 163, m, re = /<numFmt\b[^>]*numFmtId="(\d+)"/g;
    while ((m = re.exec(xml))) maxFmt = Math.max(maxFmt, +m[1]);
    this.nextFmt = maxFmt + 1;
    this.added = { fonts: [], fills: [], borders: [], xfs: [], fmts: [], dxfs: [] };
    this.maps = { fonts: {}, fills: {}, borders: {}, xfs: {}, fmts: {}, dxfs: {} };
    function intern(kind, key, xmlFrag) {
      var mp = self.maps[kind];
      if (mp[key] != null) return mp[key];
      var idx = self.base[kind] + self.added[kind].length;
      self.added[kind].push(xmlFrag); mp[key] = idx; return idx;
    }
    function rgb(c) { return '<color rgb="FF' + c + '"/>'; }
    this.font = function (f) {
      f = f || {};
      var key = JSON.stringify(f);
      return intern('fonts', key, '<font>' + (f.b ? '<b/>' : '') + (f.i ? '<i/>' : '') + '<sz val="' + (f.sz || 9) + '"/>' + rgb(f.color || C.text) + '<name val="Calibri"/><family val="2"/></font>');
    };
    this.fill = function (f) {
      if (!f) return 0;
      var spec = typeof f === 'string' ? { fg: f } : f, key = JSON.stringify(spec);
      var frag = spec.pattern
        ? '<fill><patternFill patternType="' + spec.pattern + '"><fgColor rgb="FF' + spec.fg + '"/><bgColor rgb="FF' + spec.bg + '"/></patternFill></fill>'
        : '<fill><patternFill patternType="solid"><fgColor rgb="FF' + spec.fg + '"/><bgColor indexed="64"/></patternFill></fill>';
      return intern('fills', key, frag);
    };
    this.border = function (b) {
      if (!b) return 0;
      var key = JSON.stringify(b);
      function side(tag) { var s = b[tag]; return s ? '<' + tag + ' style="' + s[0] + '">' + rgb(s[1]) + '</' + tag + '>' : '<' + tag + '/>'; }
      return intern('borders', key, '<border>' + side('left') + side('right') + side('top') + side('bottom') + '<diagonal/></border>');
    };
    this.fmt = function (code) {
      if (!code) return 0;
      if (code === '0%') return 9;
      var mp = self.maps.fmts;
      if (mp[code] != null) return mp[code];
      var id = self.nextFmt++;
      self.added.fmts.push('<numFmt numFmtId="' + id + '" formatCode="' + esc(code) + '"/>');
      mp[code] = id; return id;
    };
    // spec: {font, fill, border, h, v, wrap, indent, shrink, fmt, rot}
    this.xf = function (sp) {
      var key = JSON.stringify(sp);
      if (self.maps.xfs[key] != null) return self.maps.xfs[key];
      var fo = self.font(sp.font), fi = self.fill(sp.fill), bo = self.border(sp.border), nf = self.fmt(sp.fmt);
      var al = '';
      if (sp.h || sp.v || sp.wrap || sp.indent || sp.shrink || sp.rot)
        al = '<alignment' + (sp.h ? ' horizontal="' + sp.h + '"' : '') + ' vertical="' + (sp.v || 'center') + '"' + (sp.wrap ? ' wrapText="1"' : '') +
          (sp.indent ? ' indent="' + sp.indent + '"' : '') + (sp.shrink ? ' shrinkToFit="1"' : '') + (sp.rot ? ' textRotation="' + sp.rot + '"' : '') + '/>';
      var prot = sp.unlocked ? '<protection locked="0"/>' : '';
      var frag = '<xf numFmtId="' + nf + '" fontId="' + fo + '" fillId="' + fi + '" borderId="' + bo + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"' + (al ? ' applyAlignment="1"' : '') + (prot ? ' applyProtection="1"' : '') + (al || prot ? '>' + al + prot + '</xf>' : '/>');
      var idx = self.base.xfs + self.added.xfs.length;
      self.added.xfs.push(frag); self.maps.xfs[key] = idx; return idx;
    };
    // differential format for conditional formatting: {fill, font:{b,color}, border:{left:[style,color]}}
    this.dxf = function (sp) {
      var key = JSON.stringify(sp);
      if (self.maps.dxfs[key] != null) return self.maps.dxfs[key];
      var f = sp.font ? '<font>' + (sp.font.b ? '<b/>' : '') + (sp.font.color ? rgb(sp.font.color) : '') + '</font>' : '';
      var fl = '';
      if (sp.fill) {
        var fs = typeof sp.fill === 'string' ? { fg: sp.fill, bg: sp.fill } : sp.fill;
        fl = '<fill><patternFill' + (fs.pattern ? ' patternType="' + fs.pattern + '"' : '') + '><fgColor rgb="FF' + fs.fg + '"/><bgColor rgb="FF' + fs.bg + '"/></patternFill></fill>';
      }
      var bd = sp.border ? '<border><left style="' + sp.border.left[0] + '">' + rgb(sp.border.left[1]) + '</left></border>' : '';
      var idx = self.base.dxfs + self.added.dxfs.length;
      self.added.dxfs.push('<dxf>' + f + fl + bd + '</dxf>'); self.maps.dxfs[key] = idx; return idx;
    };
    this.toXml = function () {
      var out = xml;
      function bump(tag, kind) {
        var add = self.added[kind];
        if (!add.length) return;
        var re = new RegExp('(<' + tag + '\\b[^>]*\\bcount=")(\\d+)(")'), cnt = self.base[kind] + add.length;
        out = out.replace(re, '$1' + cnt + '$3').replace('</' + tag + '>', add.join('') + '</' + tag + '>');
      }
      bump('fonts', 'fonts'); bump('fills', 'fills'); bump('borders', 'borders'); bump('cellXfs', 'xfs');
      if (self.added.dxfs.length) {
        if (/<dxfs\b[^>]*\/>/.test(out)) out = out.replace(/<dxfs\b[^>]*\/>/, '<dxfs count="' + self.added.dxfs.length + '">' + self.added.dxfs.join('') + '</dxfs>');
        else if (/<dxfs\b/.test(out)) bump('dxfs', 'dxfs');
        else out = out.replace('</styleSheet>', '<dxfs count="' + self.added.dxfs.length + '">' + self.added.dxfs.join('') + '</dxfs></styleSheet>');
      }
      if (self.added.fmts.length) {
        if (/<numFmts\b/.test(out)) {
          var n = (/<numFmts\b[^>]*\bcount="(\d+)"/.exec(out) || [0, 0])[1];
          out = out.replace(/(<numFmts\b[^>]*\bcount=")(\d+)(")/, '$1' + (+n + self.added.fmts.length) + '$3').replace('</numFmts>', self.added.fmts.join('') + '</numFmts>');
        } else out = out.replace(/(<styleSheet\b[^>]*>)/, '$1<numFmts count="' + self.added.fmts.length + '">' + self.added.fmts.join('') + '</numFmts>');
      }
      return out;
    };
  }

  /* ---------- sheet builder ----------
   * The Gantt sheet mirrors the Tracker ROW BY ROW with formulas: Gantt row n reads Tracker row n + offset. Whether a row is a
   * project or an element, its name, its Submission / Approval dates, the SAR code, the status, the time axis and the milestones
   * in the timeline are all formulas — so a date typed in any Tracker row (also one that was empty when this sheet was generated,
   * or a new project / element) appears by itself. Only Submission Date and Approval Date are used (actual up to the data date,
   * forecast after it).
   */
  var TL0 = 9; // first timeline column
  var WIDTHS = [7, 56, 13, 13, 11, 10, 17, 12];
  var HEAD_ROWS = 9;
  var H = { OPS: 0, OPA: 1, ISP: 2, BARE: 3, KIND: 4, PID: 5, LAST: 6, MISP: 7, MBARE: 8, MKIND: 9, MPID: 10 };
  var H_LABELS = ['Own submission', 'Own approval', 'Is project row', 'Separator row', 'Row kind', 'Project row', 'Last date', 'Tracker order: is project', 'Tracker order: separator', 'Tracker order: kind', 'Tracker order: project row'];
  var SUBMITTAL_COL = { 'Not Submitted': ['F8D7DA', '8A1C1C'], 'Partialy Submitted': ['F5A300', '3D2A00'], 'Submitted': ['00778B', 'FFFFFF'], 'Under Review': ['1E6FD9', 'FFFFFF'], 'Approved': ['2E7D32', 'FFFFFF'] };
  var STATUS_COL = { 'Actual': ['2E7D32', 'FFFFFF'], 'In progress': ['1E6FD9', 'FFFFFF'], 'Forecast': ['7E57C2', 'FFFFFF'], 'No dates': ['B0BEC5', '37474F'] };
  // Date colour coding (live: depends on TODAY() and an alert-window cell the user can change)
  var DATE_COL = { done: ['2E7D32', 'FFFFFF'], over: ['C62828', 'FFFFFF'], soon: ['F57C00', 'FFFFFF'], near: ['FFE082', '5D4037'], later: ['E3F0F7', '1B5E72'] };
  var DONE_SUB = ['Submitted', 'Under Review', 'Approved'];
  /* the 5 rules for one date cell: done / overdue / due within half the window (orange) / due within the window (amber) / later.
   * st = status cell, d = date cell, win = alert window (days), gate = extra condition (e.g. "this row is an element"). */
  function dateRules(st, d, win, doneTest, gate) {
    var W = 'IF(ISNUMBER(' + win + '),' + win + ',14)', has = 'AND(' + gate + ',ISNUMBER(' + d + '),', not = 'NOT(' + doneTest + ')';
    return [
      ['done', has + doneTest + ')'],
      ['over', has + not + ',' + d + '<TODAY())'],
      ['soon', has + not + ',' + d + '>=TODAY(),' + d + '<=TODAY()+ROUND(' + W + '/2,0))'],
      ['near', has + not + ',' + d + '>TODAY()+ROUND(' + W + '/2,0),' + d + '<=TODAY()+' + W + ')'],
      ['later', has + not + ',' + d + '>TODAY()+' + W + ')']
    ];
  }
  var UNITS = { day: 270, week: 80, month: 30 };
  var SPARE_ROWS = 12; // empty Tracker rows below the last filled one that the chart already watches

  function absRef(a1) { var m = /^([A-Z]+)(\d+)$/.exec(a1); return '$' + m[1] + '$' + m[2]; }
  function q(name) { return "'" + String(name).replace(/'/g, "''") + "'!"; }

  function buildSheet(sb, model, o) {
    var cut = model.meta.cut, st = model.stats, refs = model.meta.refs || {}, lay = model.layout, TR = q(lay.sheet), g_ = lay.g;
    var scale = o.scale, N_UNITS = UNITS[scale], unitW = scale === 'day' ? 2.6 : scale === 'month' ? 8 : 3.6;
    var lastCol = TL0 + N_UNITS - 1, HC0 = lastCol + 2, rows = {}, merges = [], rowMeta = {}, c;
    function hc(i) { return HC0 + i; }
    function hl(i) { return numToCol(HC0 + i); }
    function cell(r, cc, v, spec, f) { (rows[r] = rows[r] || {})[cc] = { v: v, s: spec ? sb.xf(spec) : 0, f: f }; }
    function styleOnly(r, cc, spec) { var ex = rows[r] && rows[r][cc]; cell(r, cc, ex ? ex.v : null, spec, ex ? ex.f : undefined); }
    function merge(r1, c1, r2, c2) { if (r1 !== r2 || c1 !== c2) merges.push(numToCol(c1) + r1 + ':' + numToCol(c2) + r2); }
    function rowH(r, h) { rowMeta[r] = { h: h }; }
    var thin = function (col) { return ['thin', col]; };
    var DD = '$C$7', firstTl = numToCol(TL0), lastTl = numToCol(lastCol), START = '$E$7';
    function UE(col) { return scale === 'month' ? 'EOMONTH(' + col + '$9,0)' : col + '$9' + (scale === 'week' ? '+6' : ''); }

    // Gantt row i  <->  Tracker row (header row + 1 + i)
    var R0 = HEAD_ROWS + 1, T0 = lay.hdrRow + 1;
    var nRows = Math.max(1, Math.min(lay.lastRow, lay.lastContent + SPARE_ROWS) - lay.hdrRow);
    var lastData = R0 + nRows - 1;
    function colRange(col) { return '$' + col + '$' + R0 + ':$' + col + '$' + lastData; }
    var PIDr = colRange(hl(H.PID));
    // Row order: projects by their Priority (1, 2, 3 ...), the elements of each project by their own priority; every other Tracker row follows in Tracker order.
    var perm = [], seen = {};
    M.buildItems(model, { sort: true }).forEach(function (it) {
      var ix = it.trow - T0;
      if (it.trow && ix >= 0 && ix < nRows && !seen[ix]) { seen[ix] = 1; perm.push(ix); }
    });
    for (var pz = 0; pz < nRows; pz++) if (!seen[pz]) perm.push(pz);
    var codeCol = TR + '$' + g_.code + '$1:$' + g_.code + '$2000', progCol = TR + '$' + g_.programme + '$1:$' + g_.programme + '$2000';

    /* title, KPI cards, legend */
    var bandSpec = { font: { sz: 18, b: true, color: C.white }, fill: C.teal, h: 'left', indent: 1 };
    for (c = 1; c <= lastCol; c++) styleOnly(1, c, bandSpec);
    cell(1, 1, 'DESIGN SUBMISSION — MILESTONE GANTT', bandSpec); merge(1, 1, 1, lastCol); rowH(1, 32);
    var subSpec = { font: { sz: 9, color: C.white }, fill: C.black, h: 'left', indent: 1 };
    for (c = 1; c <= lastCol; c++) styleOnly(2, c, subSpec);
    var srcTxt = String(o.sourceName || lay.sheet), shn = lay.sheet.replace(/"/g, '""');
    cell(2, 1, 'Saudi Arabia Railways  |  Programme Controls   ·   Gantt v8.6   ·   Fully automatic: every row, date and milestone is a formula reading the ' + lay.sheet + ' sheet   ·   Source file: ' + srcTxt + '   ·   Data date ' + M.fmtDate(cut), subSpec,
      '"Saudi Arabia Railways  |  Programme Controls   ·   Gantt v7.9   ·   Fully automatic: every row, date and milestone is a formula reading the ' + shn + ' sheet   ·   Source file: ' + srcTxt.replace(/"/g, '""') + '   ·   Data date "&TEXT($C$7,"dd-mmm-yy")');
    merge(2, 1, 2, lastCol); rowH(2, 16); rowH(3, 6);
    rowH(4, 18); rowH(5, 18); rowH(6, 6);

    var legend = [
      ['◆ Submission (actual)', { fill: C.sub }, C.white], ['◇ Submission (forecast)', { fill: C.subSoft }, C.sub],
      ['● Approval (actual)', { fill: C.app }, C.white], ['○ Approval (forecast)', { fill: C.appSoft }, C.app], ['Project period (bar)', { fill: C.black }, C.white], ['Data date', { fill: C.red }, C.white]
    ];
    var span = Math.max(2, Math.ceil(22 / unitW)), lr = 4, lc = TL0;
    legend.forEach(function (lg) {
      if (lc + span - 1 > lastCol) { lr++; lc = TL0; }
      if (lr > 5) return;
      var sp = { font: { sz: 8, b: true, color: lg[2] }, fill: lg[1].fill, h: 'center', border: { left: thin(C.white), right: thin(C.white), top: thin(C.white), bottom: thin(C.white) } };
      for (var cc = lc; cc < lc + span; cc++) styleOnly(lr, cc, sp);
      cell(lr, lc, lg[0], sp); merge(lr, lc, lr, lc + span - 1);
      lc += span;
    });

    /* date colour legend (columns A-H, rows 4-5) */
    cell(4, 1, 'DATE COLOURS (live vs TODAY)  ▶', { font: { sz: 8, b: true, color: C.teal }, h: 'right', v: 'center', wrap: true }); merge(4, 1, 5, 2); styleOnly(5, 1, { font: { sz: 8 } });
    [[4, 3, 3, 'Done', 'done'], [4, 4, 4, 'Overdue', 'over'], [4, 5, 6, 'Due soon', 'soon'], [5, 3, 3, 'Near', 'near'], [5, 4, 4, 'Later', 'later']].forEach(function (L) {
      var sp = { font: { sz: 8, b: true, color: DATE_COL[L[4]][1] }, fill: DATE_COL[L[4]][0], h: 'center', border: { left: thin(C.white), right: thin(C.white), top: thin(C.white), bottom: thin(C.white) } };
      for (var cc = L[1]; cc <= L[2]; cc++) styleOnly(L[0], cc, sp);
      cell(L[0], L[1], L[3], sp); merge(L[0], L[1], L[0], L[2]);
    });
    cell(5, 5, 'orange ≤ ½ window · amber ≤ window', { font: { sz: 7, color: C.mute }, h: 'left' }); merge(5, 5, 5, 8);

    /* data date + chart start (row 7) */
    rowH(7, 15);
    cell(7, 1, 'DATA DATE (= TODAY)  ▶', { font: { sz: 9, b: true, color: C.red }, h: 'right' }); merge(7, 1, 7, 2);
    var dt0 = M.serialToDate(cut);
    cell(7, 3, cut, { font: { sz: 10, b: true, color: C.white }, fill: C.red, h: 'center', fmt: 'dd\\-mmm\\-yy', unlocked: true },
      'TODAY()'); // the data date is always today; type a date over it to look at another day
    cell(7, 4, 'CHART START ▶', { font: { sz: 9, b: true, color: C.teal }, h: 'right' });
    // chart start: 4 weeks before the earliest date (or the data date), fixed when generated so the month bands can be merged
    var lo = cut;
    model.projects.forEach(function (p) { [p.eps, p.epa, p.ps, p.pa].concat(p.elements.reduce(function (acc, e) { return acc.concat([e.ps, e.pa]); }, [])).forEach(function (d) { if (isNum(d) && d < lo) lo = d; }); });
    var startD = lo - 28, wd = M.serialToDate(startD).getUTCDay();
    if (scale === 'week') startD -= wd; // Sunday
    if (scale === 'month') { var sd = M.serialToDate(startD); startD = M.dateToSerial(new Date(Date.UTC(sd.getUTCFullYear(), sd.getUTCMonth(), 1))); }
    cell(7, 6, 'ALERT ≤ days ▶', { font: { sz: 8, b: true, color: C.teal }, h: 'right' });
    cell(7, 7, 14, { font: { sz: 10, b: true, color: C.text }, fill: 'FFF59D', h: 'center', fmt: '0" days"', unlocked: true, border: { left: thin(C.line), right: thin(C.line), top: thin(C.line), bottom: thin(C.line) } });
    cell(7, 5, startD, { font: { sz: 10, b: true, color: C.text }, fill: 'FFF59D', h: 'center', fmt: 'dd\\-mmm\\-yy', unlocked: true, border: { left: thin(C.line), right: thin(C.line), top: thin(C.line), bottom: thin(C.line) } });
    function unitDate(u) {
      if (scale === 'week') return startD + 7 * u;
      if (scale === 'day') return startD + u;
      var s0 = M.serialToDate(startD), t = s0.getUTCFullYear() * 12 + s0.getUTCMonth() + u;
      return M.dateToSerial(new Date(Date.UTC(Math.floor(t / 12), t % 12, 1)));
    }

    /* headers */
    var hSpec = { font: { sz: 9, b: true, color: C.white }, fill: C.teal, h: 'center', wrap: true, border: { left: thin(C.white), right: thin(C.white), bottom: thin(C.white) } };
    ['ID', 'Project  /  Element', 'Submission Date', 'Approval Date (design dept.)', 'Priority', 'Submittal No', 'Submittal status', 'SAR code (final)'].forEach(function (h, i) {
      var cc = i + 1;
      styleOnly(8, cc, hSpec); styleOnly(9, cc, hSpec);
      cell(8, cc, h, i === 1 ? Object.assign({}, hSpec, { h: 'left', indent: 1 }) : hSpec); merge(8, cc, 9, cc);
    });
    var groups = [];
    for (var u = 0; u < N_UNITS; u++) {
      var dd0 = M.serialToDate(unitDate(u)), key = scale === 'month' ? dd0.getUTCFullYear() : dd0.getUTCFullYear() * 12 + dd0.getUTCMonth();
      var g = groups[groups.length - 1];
      if (g && g.key === key) g.to = u; else groups.push({ key: key, from: u, to: u });
      var colL = numToCol(TL0 + u), prevL = numToCol(TL0 + u - 1);
      cell(9, TL0 + u, unitDate(u), { font: { sz: scale === 'day' ? 6 : 7.5, color: C.text }, fill: 'E3EAED', h: 'center', border: { left: thin(C.white) }, shrink: true, fmt: scale === 'month' ? 'mmm' : 'd' },
        u === 0 ? START : scale === 'month' ? 'EDATE(' + prevL + '9,1)' : prevL + '9+' + (scale === 'week' ? 7 : 1));
    }
    groups.forEach(function (g, gi) {
      var sp = { font: { sz: 9, b: true, color: C.white }, fill: gi % 2 ? C.tealDark : C.teal, h: 'center', border: { left: thin(C.white) } };
      for (var uu = g.from; uu <= g.to; uu++) styleOnly(8, TL0 + uu, sp);
      var d1 = numToCol(TL0 + g.from) + '9';
      cell(8, TL0 + g.from, '', sp, 'TEXT(' + d1 + ',"' + (scale === 'month' ? 'yyyy' : 'mmm yyyy') + '")');
      if (g.to > g.from) merge(8, TL0 + g.from, 8, TL0 + g.to);
    });
    rowH(8, 18); rowH(9, 16);
    H_LABELS.forEach(function (lbl, i) {
      var sp = { font: { sz: 8, b: true, color: C.white }, fill: C.greyDark, h: 'center', wrap: true, border: { left: thin(C.white) } };
      styleOnly(8, hc(i), sp); styleOnly(9, hc(i), sp); cell(8, hc(i), lbl, sp); merge(8, hc(i), 9, hc(i));
    });

    /* one Gantt row per Tracker row */
    var dFmt = 'dd\\-mmm\\-yy';
    var base = { font: { sz: 9, color: C.text }, fill: C.white, v: 'center', border: { left: thin(C.line), right: thin(C.line), bottom: thin(C.line) } };
    for (var i = 0; i < nRows; i++) {
      var rw = R0 + i, t = T0 + perm[i], up = rw - 1;
      rowH(rw, 27);
      function T(key) { return g_[key] ? TR + g_[key] + t : null; }
      function refsOf(tt) {
        function TT(key) { return g_[key] ? TR + g_[key] + tt : null; }
        return { NAME: 'TRIM(' + TT('name') + '&"")', PROG: 'TRIM(' + (TT('programme') || '""') + '&"")', CODE_: 'TRIM(' + (TT('code') || '""') + '&"")', LVL: TT('lvl') ? 'UPPER(TRIM(' + TT('lvl') + '&""))' : '""' };
      }
      var rf = refsOf(t), NAME = rf.NAME, PROG = rf.PROG, CODE_ = rf.CODE_, LVL = rf.LVL;
      var Kc = '$' + hl(H.KIND) + rw, PIDc = '$' + hl(H.PID) + rw, OPS = '$' + hl(H.OPS) + rw, OPA = '$' + hl(H.OPA) + rw;
      var ISP = '$' + hl(H.ISP) + rw, BARE = '$' + hl(H.BARE) + rw;
      var hs = { font: { sz: 8, color: C.mute }, h: 'center', border: { bottom: thin(C.grid) } };
      function hput(k, f, fmt) { cell(rw, hc(k), '', Object.assign({}, hs, fmt ? { fmt: fmt } : {}), f); }
      hput(H.OPS, 'IF(ISNUMBER(' + TR + g_.ps + t + '),' + TR + g_.ps + t + ',"")', dFmt);
      hput(H.OPA, 'IF(ISNUMBER(' + TR + g_.pa + t + '),' + TR + g_.pa + t + ',"")', dFmt);
      hput(H.ISP, 'OR(' + LVL + '="P",AND(' + LVL + '<>"E",' + PROG + '<>""))');
      hput(H.BARE, 'AND(' + ISP + ',' + NAME + '="",' + CODE_ + '="")');
      // Tracker-order block: the project / element decision is made in Tracker order (a row belongs to the project above it in the Tracker);
      // the sorted rows above just read their answer from here.
      var tm = T0 + i, rm = refsOf(tm), MISP = '$' + hl(H.MISP) + rw, MBARE = '$' + hl(H.MBARE) + rw, MK = '$' + hl(H.MKIND) + rw, MPp = '$' + hl(H.MPID) + up;
      hput(H.MISP, 'OR(' + rm.LVL + '="P",AND(' + rm.LVL + '<>"E",' + rm.PROG + '<>""))');
      hput(H.MBARE, 'AND(' + MISP + ',' + rm.NAME + '="",' + rm.CODE_ + '="")');
      hput(H.MKIND, 'IF(' + MBARE + ',"",IF(' + rm.NAME + '="","",IF(' + MISP + ',IF(' + MPp + '="","P",IF(AND(' + rm.CODE_ + '="",INDEX(' + codeCol + ',' + MPp + ')<>"",' + rm.PROG + '=TRIM(INDEX(' + progCol + ',' + MPp + ')&"")),"E","P")),IF(' + MPp + '<>"","E",""))))');
      hput(H.MPID, 'IF(' + MK + '="P",' + tm + ',IF(' + MBARE + ',"",' + MPp + '))');
      var mrow = R0 + perm[i];
      hput(H.KIND, '$' + hl(H.MKIND) + '$' + mrow);
      hput(H.PID, '$' + hl(H.MPID) + '$' + mrow);
      // dates: an element shows its own; a level-1 project shows MIN of its elements' submission dates and MAX of their approval dates
      // (the rows BELOW it — so typed overrides in C / D of the elements flow up, with no circular reference). No elements: its own dates.
      function below(col) { return '$' + col + '$' + (rw + 1) + ':$' + col + '$' + lastData; }
      function rollup(fn, own, cCol) {
        var p = rw < lastData ? 'IF(COUNTIFS(' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E",' + below(cCol) + ',">0")>0,_xlfn.' + fn + '(' + below(cCol) + ',' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E"),' + own + ')' : own;
        return 'IF(' + Kc + '="E",' + own + ',IF(' + Kc + '="P",' + p + ',""))';
      }
      var lastF = 'IF(' + Kc + '="P",IF(MAX($C' + rw + ',$D' + rw + (rw < lastData ? ',IF(COUNTIFS(' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E",' + below('C') + ',">0")>0,_xlfn.MAXIFS(' + below('C') + ',' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E"),0)' : '') + ')=0,"",MAX($C' + rw + ',$D' + rw + (rw < lastData ? ',IF(COUNTIFS(' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E",' + below('C') + ',">0")>0,_xlfn.MAXIFS(' + below('C') + ',' + below(hl(H.PID)) + ',' + PIDc + ',' + below(hl(H.KIND)) + ',"E"),0)' : '') + ')),"")';
      hput(H.LAST, lastF, dFmt);
      for (c = 1; c <= 8; c++) cell(rw, c, '', Object.assign({}, base, { h: c === 2 ? 'left' : 'center' }));
      var Cc = '$C' + rw, Dc = '$D' + rw;
      var cnt0 = 'COUNT(' + Cc + ',' + Dc + ')';
      cell(rw, 1, '', Object.assign({}, base, { h: 'center', font: { sz: 8.5, b: true, color: C.mute } }),
        'IF(' + Kc + '="P",COUNTIF(' + hl(H.KIND) + '$' + R0 + ':' + hl(H.KIND) + rw + ',"P"),IF(' + Kc + '="E",COUNTIF(' + hl(H.KIND) + '$' + R0 + ':' + hl(H.KIND) + rw + ',"P")&"."&COUNTIFS(' + hl(H.PID) + '$' + R0 + ':' + hl(H.PID) + rw + ',' + PIDc + ',' + hl(H.KIND) + '$' + R0 + ':' + hl(H.KIND) + rw + ',"E"),""))');
      cell(rw, 2, '', Object.assign({}, base, { h: 'left', indent: 1, wrap: true }),
        'IF(' + Kc + '="P",IF(OR(' + CODE_ + '="",' + CODE_ + '="-"),"",' + CODE_ + '&" — ")&' + NAME + ',IF(' + Kc + '="E",' + NAME + ',""))');
      cell(rw, 3, '', Object.assign({}, base, { h: 'center', fmt: dFmt, unlocked: true, font: { sz: 9, b: true, color: C.text } }), rollup('MINIFS', OPS, 'C'));
      cell(rw, 4, '', Object.assign({}, base, { h: 'center', fmt: dFmt, unlocked: true, font: { sz: 9, b: true, color: C.text } }), rollup('MAXIFS', OPA, 'D'));
      // Priority: read from the Tracker's Priority column
      cell(rw, 5, '', Object.assign({}, base, { h: 'center', font: { sz: 10, b: true, color: C.text } }), g_.pri ? 'IF(' + Kc + '="","",' + TR + g_.pri + t + '&"")' : '""');
      // final SAR code: the code of the last design stage that has one (Detailed, else Preliminary, else Concept)
      var sarRefs = (g_.fcode ? [g_.fcode] : (g_.sars || [])).map(function (l) { return 'TRIM(' + TR + l + t + '&"")'; }); // with a Code column only that column counts (no guessing from the stage codes)
      var finalF = sarRefs.length ? sarRefs.slice(0, -1).reduceRight(function (acc, ref) { return 'IF(' + ref + '<>"",' + ref + ',' + acc + ')'; }, sarRefs[sarRefs.length - 1]) : '""';
      cell(rw, 6, '', Object.assign({}, base, { h: 'center', font: { sz: 10, b: true, color: C.text } }), g_.rev ? 'IF(' + Kc + '="","",' + TR + g_.rev + t + '&"")' : '""'); // submittal number = how many times it was submitted (first = 1)
      cell(rw, 7, '', Object.assign({}, base, { h: 'center', font: { sz: 9, b: true, color: C.text } }), g_.subst ? 'IF(' + Kc + '="","",TRIM(' + TR + g_.subst + t + '&""))' : '""');
      cell(rw, 8, '', Object.assign({}, base, { h: 'center', font: { sz: 10, b: true, color: C.text } }), 'IF(' + Kc + '="","",UPPER(' + finalF + '))');
      // milestones: ◆/◇ submission (actual / forecast), ●/○ approval
      for (var uu = 0; uu < N_UNITS; uu++) {
        var col = numToCol(TL0 + uu);
        var inU = function (X_) { return 'AND(ISNUMBER(' + X_ + '),' + X_ + '>=' + col + '$9,' + X_ + '<=' + UE(col) + ')'; };
        cell(rw, TL0 + uu, '', { border: { left: thin(C.grid), bottom: thin(C.line) }, h: 'center', font: { sz: 11, b: true, color: C.text }, v: 'center' },
          'IF(' + Kc + '="P","",IF(' + inU(Dc) + ',IF(' + Dc + '<=' + DD + ',"●","○"),IF(' + inU(Cc) + ',IF(' + Cc + '<=' + DD + ',"◆","◇"),"")))');
      }
    }

    /* conditional formatting */
    var pri = 1, blocks = [];
    function cf(sqref, formula, dxf, type, op) {
      var blk = blocks.filter(function (x) { return x.sqref === sqref; })[0];
      if (!blk) { blk = { sqref: sqref, rules: [] }; blocks.push(blk); }
      blk.rules.push('<cfRule type="' + (type || 'expression') + '" dxfId="' + dxf + '" priority="' + (pri++) + '"' + (op ? ' operator="' + op + '"' : '') + '><formula>' + esc(formula) + '</formula></cfRule>');
    }
    var TLr = firstTl + R0 + ':' + lastTl + lastData, cc0 = firstTl + R0, kc = '$' + hl(H.KIND) + R0;
    // level-1 project: one BAR for its whole period (MIN submission -> MAX approval); solid up to the data date, hatched after it
    var lo_ = '$C' + R0, hi_ = '$' + hl(H.LAST) + R0, T0c = firstTl;
    cf(TLr, 'AND(' + kc + '="P",ISNUMBER($C' + R0 + '),ISNUMBER(' + hi_ + '),' + lo_ + '<=' + DD + ',' + lo_ + '<=' + UE(T0c) + ',MIN(' + hi_ + ',' + DD + ')>=' + T0c + '$9)', sb.dxf({ fill: C.black }));
    cf(TLr, 'AND(' + kc + '="P",ISNUMBER($C' + R0 + '),ISNUMBER(' + hi_ + '),' + hi_ + '>' + DD + ',MAX(' + lo_ + ',' + DD + '+1)<=' + UE(T0c) + ',' + hi_ + '>=' + T0c + '$9)', sb.dxf({ fill: { pattern: 'lightUp', fg: C.black, bg: 'C9CED1' } }));
    cf(TLr, 'OR(' + cc0 + '="◆",' + cc0 + '="◇")', sb.dxf({ font: { b: true, color: C.sub } }));
    cf(TLr, 'OR(' + cc0 + '="●",' + cc0 + '="○")', sb.dxf({ font: { b: true, color: C.app } }));
    var ddTest = 'AND(' + DD + '>=' + firstTl + '$9,' + DD + '<=' + UE(firstTl) + ')';
    cf(TLr, ddTest, sb.dxf({ fill: C.redSoft, border: { left: ['thin', C.red] } }));
    var monthStart = scale === 'month' ? 'MONTH(' + firstTl + '$9)=1' : scale === 'week' ? 'DAY(' + firstTl + '$9)<=7' : 'DAY(' + firstTl + '$9)=1';
    cf(TLr, monthStart, sb.dxf({ border: { left: ['thin', C.gridMonth] } }));
    cf(TLr, kc + '="P"', sb.dxf({ fill: C.band }));
    cf(firstTl + '7:' + lastTl + '7', ddTest, sb.dxf({ fill: C.red }));
    cf(firstTl + '9:' + lastTl + '9', ddTest, sb.dxf({ fill: C.red, font: { b: true, color: C.white } }));
    var TBL = 'A' + R0 + ':H' + lastData;
    cf(TBL, kc + '="P"', sb.dxf({ fill: C.black, font: { b: true, color: C.white } }));
    Object.keys(SUBMITTAL_COL).forEach(function (k) { cf('G' + R0 + ':G' + lastData, '"' + k + '"', sb.dxf({ fill: SUBMITTAL_COL[k][0], font: { b: true, color: SUBMITTAL_COL[k][1] } }), 'cellIs', 'equal'); });
    ['A', 'B', 'C', 'D'].forEach(function (k) { cf('H' + R0 + ':H' + lastData, '"' + k + '"', sb.dxf({ fill: CODE[k], font: { b: true, color: C.white } }), 'cellIs', 'equal'); });
    // date cells carry the milestone colours: solid = actual, pale = forecast
    var stG = '$G' + R0, elG = kc + '="E"', WIN = '$G$7';
    function dateCf(col, doneTest) {
      dateRules(stG, col + R0, WIN, doneTest, elG).forEach(function (r) { cf(col + R0 + ':' + col + lastData, r[1], sb.dxf({ fill: DATE_COL[r[0]][0], font: { b: true, color: DATE_COL[r[0]][1] } })); });
    }
    dateCf('C', 'OR(' + DONE_SUB.map(function (k) { return stG + '="' + k + '"'; }).join(',') + ')');
    dateCf('D', stG + '="Approved"');

    var lastRow = lastData;

    /* serialise */
    var xml = [], rowNums = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
    rowNums.forEach(function (rn) {
      var rm = rowMeta[rn] || {}, cs = rows[rn], colNums = Object.keys(cs).map(Number).sort(function (a, b) { return a - b; });
      var parts = ['<row r="' + rn + '"' + (rm.h ? ' ht="' + rm.h + '" customHeight="1"' : '') + '>'];
      colNums.forEach(function (cn) {
        var ce = cs[cn], ref = numToCol(cn) + rn, v = ce.v;
        if (ce.f) {
          if (typeof v === 'number') parts.push('<c r="' + ref + '" s="' + ce.s + '"><f>' + esc(ce.f) + '</f><v>' + v + '</v></c>');
          else parts.push('<c r="' + ref + '" s="' + ce.s + '" t="str"><f>' + esc(ce.f) + '</f><v>' + esc(clean(v == null ? '' : v)) + '</v></c>');
        } else if (v == null || v === '') parts.push('<c r="' + ref + '" s="' + ce.s + '"/>');
        else if (typeof v === 'number') parts.push('<c r="' + ref + '" s="' + ce.s + '"><v>' + v + '</v></c>');
        else parts.push('<c r="' + ref + '" s="' + ce.s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(clean(v)) + '</t></is></c>');
      });
      parts.push('</row>'); xml.push(parts.join(''));
    });
    var lastHelper = hc(H.MPID), cols = ['<cols>'];
    WIDTHS.forEach(function (w, k) { cols.push('<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + w + '" customWidth="1"/>'); });
    cols.push('<col min="' + TL0 + '" max="' + lastCol + '" width="' + unitW + '" customWidth="1"/>');
    cols.push('<col min="' + (lastCol + 1) + '" max="' + (lastCol + 1) + '" width="2.5" customWidth="1" collapsed="1"/>');
    cols.push('<col min="' + HC0 + '" max="' + lastHelper + '" width="11" hidden="1" outlineLevel="1" customWidth="1"/></cols>');
    var cfXml = blocks.map(function (b) { return '<conditionalFormatting sqref="' + b.sqref + '">' + b.rules.join('') + '</conditionalFormatting>'; }).join('');
    var sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><tabColor rgb="FF' + C.red + '"/><outlinePr summaryBelow="0"/><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<dimension ref="A1:' + numToCol(lastHelper) + lastRow + '"/>' +
      '<sheetViews><sheetView showGridLines="0" tabSelected="1" zoomScale="90" zoomScaleNormal="90" workbookViewId="0">' +
      '<pane xSplit="2" ySplit="' + HEAD_ROWS + '" topLeftCell="C' + (HEAD_ROWS + 1) + '" activePane="bottomRight" state="frozen"/>' +
      '<selection pane="topRight" activeCell="C1" sqref="C1"/><selection pane="bottomLeft" activeCell="A' + (HEAD_ROWS + 1) + '" sqref="A' + (HEAD_ROWS + 1) + '"/>' +
      '<selection pane="bottomRight" activeCell="C' + (HEAD_ROWS + 1) + '" sqref="C' + (HEAD_ROWS + 1) + '"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="14.4" outlineLevelCol="1"/>' + cols.join('') +
      '<sheetData>' + xml.join('') + '</sheetData>' +
      '<sheetProtection sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0"/>' +
      '<mergeCells count="' + merges.length + '">' + merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' + cfXml +
      '<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
      '<pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' +
      '<headerFooter><oddFooter>&amp;L&amp;8SAR — Design Submission Gantt&amp;C&amp;8Page &amp;P of &amp;N&amp;R&amp;8Printed &amp;D</oddFooter></headerFooter>' +
      '</worksheet>';
    return { xml: sheet, lastData: lastData, lastRow: lastRow, lastCol: lastCol };
  }

  /* ---------- write revised dates into the Tracker sheet itself ---------- */
  // Write one Tracker cell: a number (null = empty it) or, when `value` is a string, a text cell. Keeps the cell's style.
  function setNumberCell(xml, ref, value, styleFallback) {
    var m = /^([A-Z]+)(\d+)$/.exec(ref), col = M.colToNum(m[1]), rn = m[2];
    function build(st) {
      var s_ = st ? ' s="' + st + '"' : '';
      if (value == null) return '<c r="' + ref + '"' + s_ + '/>';
      if (value && typeof value === 'object') return '<c r="' + ref + '"' + s_ + ' t="str"><f>' + esc(value.f) + '</f><v>' + esc(clean(value.v == null ? '' : value.v)) + '</v></c>'; // formula with its cached value
      if (typeof value === 'string') return '<c r="' + ref + '"' + s_ + ' t="inlineStr"><is><t xml:space="preserve">' + esc(clean(value)) + '</t></is></c>';
      return '<c r="' + ref + '"' + s_ + '><v>' + value + '</v></c>';
    }
    var cellRe = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    var ex = cellRe.exec(xml);
    if (ex) { var st = /\bs="(\d+)"/.exec(ex[1]); return xml.replace(cellRe, function () { return build(st ? st[1] : ''); }); }
    if (value == null) return xml; // nothing to clear
    var rowRe = new RegExp('(<row r="' + rn + '"[^>]*?)(/>|>([\\s\\S]*?)</row>)'), rm = rowRe.exec(xml);
    if (!rm) return xml; // row missing: leave the tracker untouched rather than guess
    var body = rm[3] || '', pos = body.length, cr = /<c r="([A-Z]+)\d+"/g, c;
    while ((c = cr.exec(body))) if (M.colToNum(c[1]) > col) { pos = c.index; break; }
    var open = rm[1].replace(/\s*spans="[^"]*"/, ''), cell = build(styleFallback);
    return xml.replace(rowRe, function () { return open + '>' + body.slice(0, pos) + cell + body.slice(pos) + '</row>'; });
  }
  async function patchTracker(zip, loc, model) {
    var edits = ((model.revised && model.revised.edits) || []).concat((model.manual && model.manual.edits) || []);
    if (!edits.length) return 0;
    var sh = loc.sheets.filter(function (x) { return x.name === model.layout.sheet; })[0];
    if (!sh) return 0;
    var xml = await M.readText(zip, sh.path), n = 0, g = model.layout.g;
    var sty = {};
    [g.ps, g.pa, g.subst].forEach(function (col) { if (!col) return; var m = new RegExp('<c r="' + col + '\\d+"[^>]*?\\bs="(\\d+)"').exec(xml); sty[col] = m ? m[1] : ''; });
    edits.forEach(function (e) { var before = xml; xml = setNumberCell(xml, e.col + e.row, e.value, sty[e.col]); if (xml !== before) n++; });
    zip.file(sh.path, xml);
    return n;
  }

  /* remove a column from every conditional-format block (Excel merges ranges when formats are pasted, e.g. "AK88:AK106 AH109 AG18:AG474"); a block left with no range is dropped */
  function stripCfCol(xml, col) {
    return xml.replace(/<conditionalFormatting sqref="([^"]*)">[\s\S]*?<\/conditionalFormatting>/g, function (blk, sq) {
      var keep = sq.split(/\s+/).filter(function (t) { var m = /^\$?([A-Z]+)\$?\d+(?::\$?([A-Z]+)\$?\d+)?$/.exec(t); return !(m && m[1] === col && (!m[2] || m[2] === col)); });
      if (keep.length === sq.split(/\s+/).length) return blk;
      return keep.length ? blk.replace('sqref="' + sq + '"', 'sqref="' + keep.join(' ') + '"') : '';
    });
  }

  /* ---------- colour code the Status (submittal) column of the Tracker sheet ---------- */
  async function colourTrackerStatus(zip, loc, model, sb) {
    var g = model.layout.g, sh = loc.sheets.filter(function (x) { return x.name === model.layout.sheet; })[0];
    if (!sh || (!g.subst && !g.fcode)) return false;
    var xml = await M.readText(zip, sh.path), r0 = model.layout.hdrRow + 1, r1 = model.layout.lastRow, pri = 900, blocks = '';
    function block(col, pal, fontOf) {
      if (!col) return;
      var sq = col + r0 + ':' + col + r1;
      xml = stripCfCol(xml, col); // idempotent (also drops the same block written for another last row, or merged into other ranges)
      blocks += '<conditionalFormatting sqref="' + sq + '">' + Object.keys(pal).map(function (k) {
        return '<cfRule type="cellIs" dxfId="' + sb.dxf({ fill: pal[k][0], font: { b: true, color: pal[k][1] } }) + '" priority="' + (pri++) + '" operator="equal"><formula>"' + k + '"</formula></cfRule>';
      }).join('') + '</conditionalFormatting>';
    }
    block(g.subst, SUBMITTAL_COL);
    // date columns: Submission Date and Approval Date coloured by the row's submittal status and today's date (alert window = the control panel's AT-RISK WINDOW cell)
    if (g.subst && g.ps && g.pa) {
      var win = '$' + ((model.meta.refs && model.meta.refs.win) || 'C6').replace(/(\d+)/, '$$$1'), stc = '$' + g.subst + r0, gate = 'TRIM(' + stc + '&"")<>""';
      [[g.ps, 'OR(' + DONE_SUB.map(function (k) { return stc + '="' + k + '"'; }).join(',') + ')'], [g.pa, stc + '="Approved"']].forEach(function (pr) {
        var sq = pr[0] + r0 + ':' + pr[0] + r1;
        xml = stripCfCol(xml, pr[0]);
        blocks += '<conditionalFormatting sqref="' + sq + '">' + dateRules(stc, pr[0] + r0, win, pr[1], gate).map(function (r) {
          return '<cfRule type="expression" dxfId="' + sb.dxf({ fill: DATE_COL[r[0]][0], font: { b: true, color: DATE_COL[r[0]][1] } }) + '" priority="' + (pri++) + '"><formula>' + esc(r[1]) + '</formula></cfRule>';
        }).join('') + '</conditionalFormatting>';
      });
    }
    var codePal = {}; Object.keys(CODE).forEach(function (k) { codePal[k] = [CODE[k], 'FFFFFF']; });
    block(g.fcode, codePal); // the final SAR code (A / B / C / D)
    // conditional formats come before the data validations in a worksheet part
    var at = xml.search(/<dataValidations\b/);
    if (at < 0) at = xml.search(/<hyperlinks\b|<printOptions\b|<pageMargins\b/);
    if (at < 0) return false;
    xml = xml.slice(0, at) + blocks + xml.slice(at);
    if (g.fcode) { // drop-down list A / B / C / D on the Code column (unless it already has a validation)
      var sqv = g.fcode + r0 + ':' + g.fcode + r1;
      if (!new RegExp('<dataValidation [^>]*sqref="[^"]*\\b' + g.fcode + r0 + '\\b').test(xml)) {
        var dv = '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Invalid entry" error="Choose the SAR code: A, B, C or D." sqref="' + sqv + '"><formula1>"A,B,C,D"</formula1></dataValidation>';
        if (/<dataValidations\b[^>]*count="(\d+)"/.test(xml)) xml = xml.replace(/(<dataValidations\b[^>]*count=")(\d+)(")/, function (m0, a, n, b) { return a + (+n + 1) + b; }).replace('</dataValidations>', dv + '</dataValidations>');
        else xml = xml.replace(/<pageMargins\b|<printOptions\b|<hyperlinks\b/, '<dataValidations count="1">' + dv + '</dataValidations>$&');
      }
    }
    zip.file(sh.path, xml);
    return true;
  }

  /* Colour coding only (no Gantt sheet): for a workbook that is going back online as it is. */
  async function colourTrackerOnly(zip, model) {
    var loc = await M.locateSheets(zip), sb = new StyleBook(await M.readText(zip, 'xl/styles.xml'));
    var ok = await colourTrackerStatus(zip, loc, model, sb);
    zip.file('xl/styles.xml', sb.toXml());
    return ok;
  }


  /* ---------- order the Tracker sheet itself by priority ----------
   * Projects 1, 2, 3 ...; inside a project its elements by their own priority (ties keep the Tracker order, blank / "-" last,
   * empty spare rows stay at the end of the project). A project travels with its elements as one block. Formulas are re-pointed
   * (shared formulas are written out first), row heights / grouping / styles move with their rows.
   * Returns { rowMap: {oldRow: newRow} } or null when nothing had to move (or the sheet has merged cells in the way). */
  function unx(t) { return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
  function shiftFormula(f, dr, dc) {
    return f.split(/("(?:[^"]|"")*")/).map(function (part, i) {
      if (i % 2) return part;
      return part.replace(/(?<![A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g, function (m0, d1, col, d2, row) {
        var c2 = d1 ? col : M.numToCol(M.colToNum(col) + dc), r2 = d2 ? +row : +row + dr;
        return d1 + c2 + d2 + r2;
      });
    }).join('');
  }
  async function sortTracker(zip, loc, model) {
    var lay = model.layout, sh = loc.sheets.filter(function (x) { return x.name === lay.sheet; })[0];
    if (!sh || !model.projects.length) return null;
    var projs = model.projects.slice().sort(function (a, b) { return a.row - b.row; });
    var start = projs[0].row, end = Math.max(lay.lastContent || 0, projs.reduce(function (m, p) { return Math.max(m, p.row, p.elements.reduce(function (n, e) { return Math.max(n, e.row); }, 0)); }, 0));
    var xml = await M.readText(zip, sh.path);
    var mc = xml.match(/<mergeCell\b[^>]*ref="[^"]+"/g) || [];
    for (var i = 0; i < mc.length; i++) { var nums = mc[i].match(/\d+/g).map(Number); if (nums[nums.length - 1] >= start && nums[0] <= end) return null; }
    // blocks: project row + its element rows + the empty rows that follow it
    var blocks = projs.map(function (p, k) {
      var last = (k + 1 < projs.length ? projs[k + 1].row - 1 : end), elRows = {}, pos = [];
      p.elements.forEach(function (e) { elRows[e.row] = e; });
      var els = [], rest = [];
      for (var r = p.row + 1; r <= last; r++) (elRows[r] ? els : rest).push(elRows[r] || r);
      els = els.map(function (e, j) { return { row: e.row, pri: e.pri, j: j }; }).sort(function (a, b) { return a.pri === b.pri ? a.j - b.j : a.pri < b.pri ? -1 : 1; });
      return { pri: p.pri, k: k, rows: [p.row].concat(els.map(function (e) { return e.row; })).concat(rest) };
    });
    blocks.sort(function (a, b) { return a.pri === b.pri ? a.k - b.k : a.pri < b.pri ? -1 : 1; });
    var order = []; blocks.forEach(function (b) { order = order.concat(b.rows); }); // order[i] = old row that goes to row start + i
    var rowMap = {}, moved = false;
    order.forEach(function (old, i) { rowMap[old] = start + i; if (old !== start + i) moved = true; });
    if (!moved) return null;

    // 1. write every shared formula out (a shared group cannot be split across rows that move)
    var masters = {};
    xml = xml.replace(/<c\b([^>]*?)\br="([A-Z]+)(\d+)"([^>]*?)>(<f\b[^>]*\/>|<f\b(?:[^>]*[^\/>])?>[\s\S]*?<\/f>)([\s\S]*?)<\/c>/g, function (m0, a1, col, row, a2, f, rest) {
      var fa = (/<f\b([^>]*?)\/?>/.exec(f) || [])[1] || '';
      if (!/\bt="shared"/.test(fa)) return m0;
      var si = /\bsi="(\d+)"/.exec(fa)[1], text = /<f\b(?:[^>]*[^\/>])?>([\s\S]*?)<\/f>/.exec(f);
      if (text && text[1]) masters[si] = { col: M.colToNum(col), row: +row, f: unx(text[1]) };
      var mst = masters[si]; if (!mst) return m0;
      var out = shiftFormula(mst.f, +row - mst.row, M.colToNum(col) - mst.col);
      return '<c' + a1 + 'r="' + col + row + '"' + a2 + '><f>' + esc(out).replace(/&quot;/g, '"') + '</f>' + rest + '</c>';
    });
    // 2. move the rows
    var rows = {}, firstAt = -1, lastEnd = -1, re = /<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, mm;
    while ((mm = re.exec(xml))) {
      var rn = +(/\br="(\d+)"/.exec(mm[0])[1]);
      if (rn >= start && rn <= end) { rows[rn] = mm[0]; if (firstAt < 0) firstAt = mm.index; lastEnd = mm.index + mm[0].length; }
    }
    if (firstAt < 0) return null;
    var newRows = order.map(function (old) {
      var nw = rowMap[old], x = rows[old], dr = nw - old;
      if (!x) return '';
      return x.replace(/^<row\b([^>]*?)\br="\d+"/, '<row$1r="' + nw + '"').replace(/<c\b([^>]*?)\br="([A-Z]+)\d+"([^>]*?)(\/?)>([\s\S]*?)(?=<c\b|<\/row>|$)/g, function (m0, a1, col, a2, sl, body) {
        var b = body.replace(/(<f\b(?:[^>]*[^\/>])?>)([\s\S]*?)(<\/f>)/, function (q, o, t, c3) { return o + esc(shiftFormula(unx(t), dr, 0)).replace(/&quot;/g, '"') + c3; });
        return '<c' + a1 + 'r="' + col + nw + '"' + a2 + sl + '>' + b;
      });
    }).join('');
    xml = xml.slice(0, firstAt) + newRows + xml.slice(lastEnd);
    // 3. status / code columns: formats and drop-downs that skipped the project rows now cover the whole column
    var g = lay.g, r0 = lay.hdrRow + 1, r1 = lay.lastRow;
    [g.subst, g.fcode].filter(Boolean).forEach(function (col) {
      var full = col + r0 + ':' + col + r1, re2 = new RegExp('(<(?:dataValidation|conditionalFormatting)\\b[^>]*?sqref=")((?:' + col + '\\d+(?::' + col + '\\d+)?\\s*)+)(")', 'g');
      xml = xml.replace(re2, function (m0, a, ref, b) { return /^[A-Z]+\d+:[A-Z]+\d+$/.test(ref.trim()) && ref.trim() === full ? m0 : a + full + b; });
    });
    zip.file(sh.path, xml);
    return { rowMap: rowMap };
  }
  // run fn with the model's row numbers translated to the new Tracker order, then put them back
  function withRows(model, rowMap, fn) {
    var saved = [];
    function mv(o) { saved.push([o, o.row]); if (rowMap[o.row]) o.row = rowMap[o.row]; }
    model.projects.forEach(function (p) { mv(p); p.elements.forEach(mv); });
    try { return fn(); } finally { saved.forEach(function (x) { x[0].row = x[1]; }); }
  }

  /* ---------- put the project / element grouping of the Tracker back in order ----------
   * Editors who sort or paste in Excel leave the group markers behind: the Programme tag in column A (which drives the Lvl column), the row outline level and the
   * project-row / element-row formatting. The groups are known from the Project Code, so each project row gets its tag, outline level 0 and project formatting and each
   * of its element rows gets no tag, outline level 1 and element formatting. Values are never changed. Returns the number of rows that were corrected. */
  async function repairGroups(zip, loc, model) {
    var lay = model.layout, g = lay.g, sh = loc.sheets.filter(function (x) { return x.name === lay.sheet; })[0];
    if (!sh || !model.projects.length || !g.programme) return 0;
    var xml = await M.readText(zip, sh.path), A = g.programme, n = 0;
    var kindOf = {}, prog = '';
    model.projects.slice().sort(function (a, b) { return a.row - b.row; }).forEach(function (p) {
      if (p.programme) prog = p.programme;
      kindOf[p.row] = { k: 'P', prog: prog || p.programme || '' };
      p.elements.forEach(function (e) { kindOf[e.row] = { k: 'E' }; });
    });
    var rowRe = /<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, m, rows = {};
    while ((m = rowRe.exec(xml))) { var rn = +(/\br="(\d+)"/.exec(m[1])[1]); if (kindOf[rn]) rows[rn] = m; }
    var pr = model.projects.slice().sort(function (a, b) { return a.row - b.row; })[0];
    var tp = pr && rows[pr.row], te = pr && pr.elements.length && rows[pr.elements[0].row];
    if (!tp || !te) return 0;
    function styles(rm) { var o = {}; (rm[3] || '').replace(/<c\b[^>]*?\br="([A-Z]+)\d+"[^>]*?(?:\/>|>)/g, function (c0, col) { var q = /\bs="(\d+)"/.exec(c0); o[col] = q ? q[1] : ''; return c0; }); return o; }
    var sP = styles(tp), sE = styles(te);
    function attrs(rm, drop) { var a = rm[1].replace(/\s*\/$/, ''); drop.forEach(function (k) { a = a.replace(new RegExp('\\s+' + k + '="[^"]*"'), ''); }); return a; }
    var out = xml.replace(rowRe, function (all, at, tail, body) {
      var rn = +(/\br="(\d+)"/.exec(at)[1]), kd = kindOf[rn];
      if (!kd) return all;
      var isP = kd.k === 'P', before = all, a = at.replace(/\s*\/$/, '');
      if (isP) { // project row: the template's row format, no outline level
        a = a.replace(/\s+(s|customFormat|outlineLevel)="[^"]*"/g, '');
        var ts = /\bs="(\d+)"/.exec(tp[1]);
        if (ts) a += ' s="' + ts[1] + '" customFormat="1"';
        if (!/\bht="/.test(a)) a += ' ht="48" customHeight="1"';
      } else { a = a.replace(/\s+(s|customFormat|outlineLevel)="[^"]*"/g, '') + ' outlineLevel="1"'; }
      var b = body || '';
      // programme tag in column A
      var aRe = new RegExp('<c\\b([^>]*?)\\br="' + A + rn + '"([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)'), am = aRe.exec(b);
      if (isP) {
        var has = am && /<v>|<is>/.test(am[0]);
        if (!has && kd.prog) {
          var st = am ? (/\bs="(\d+)"/.exec(am[0]) || [])[1] : sP[A], cell = '<c r="' + A + rn + '"' + (st ? ' s="' + st + '"' : '') + ' t="inlineStr"><is><t>' + esc(kd.prog) + '</t></is></c>';
          b = am ? b.replace(aRe, cell) : cell + b;
        }
      } else if (am && /<v>|<is>/.test(am[0])) {
        var st2 = (/\bs="(\d+)"/.exec(am[0]) || [])[1];
        b = b.replace(aRe, '<c r="' + A + rn + '"' + (st2 ? ' s="' + st2 + '"' : '') + '/>');
      }
      // Lvl column: =IF($A="","E","P") with the right cached value (written explicitly so a stale shared formula or an empty cell cannot keep the old group)
      if (g.lvl) {
        var lRe = new RegExp('<c\\b([^>]*?)\\br="' + g.lvl + rn + '"([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)'), lm = lRe.exec(b), lst = lm ? (/\bs="(\d+)"/.exec(lm[0]) || [])[1] : '';
        var tag = isP ? 'P' : 'E';
        var lcell = '<c r="' + g.lvl + rn + '"' + (lst ? ' s="' + lst + '"' : '') + ' t="str"><f>IF($' + A + rn + '="","E","P")</f><v>' + tag + '</v></c>';
        if (lm) b = b.replace(lRe, lcell);
        else {
          var at = -1, lc = M.colToNum(g.lvl), cr = /<c\b[^>]*?\br="([A-Z]+)\d+"/g, cm;
          while ((cm = cr.exec(b))) if (M.colToNum(cm[1]) > lc) { at = cm.index; break; }
          b = at < 0 ? b + lcell : b.slice(0, at) + lcell + b.slice(at);
        }
      }
      // cell formats that belong to the other kind of row
      var mine = isP ? sP : sE, other = isP ? sE : sP;
      b = b.replace(/<c\b([^>]*?)\br="([A-Z]+)\d+"([^>]*?)(\/?)>/g, function (c0, a1, col, a2, sl) {
        var q = /\bs="(\d+)"/.exec(a1 + a2);
        if (q && other[col] != null && mine[col] != null && other[col] !== mine[col] && q[1] === other[col]) return c0.replace('s="' + q[1] + '"', 's="' + mine[col] + '"');
        return c0;
      });
      var res = '<row' + a + '>' + b + '</row>';
      if (res.replace(/\s+x14ac:dyDescent="[^"]*"/, '') !== before.replace(/\s+x14ac:dyDescent="[^"]*"/, '')) n++;
      return res;
    });
    if (n) zip.file(sh.path, out);
    return n;
  }

  /* ---------- put the sheet into the workbook package ---------- */
  async function build(zip, model, opts) {
    opts = opts || {};
    var scale = opts.scale || 'week';
    var loc = await M.locateSheets(zip);
    var patched = await patchTracker(zip, loc, model);
    var regrouped = opts.sortTracker === false ? 0 : await repairGroups(zip, loc, model);
    var sorted = opts.sortTracker === false ? null : await sortTracker(zip, loc, model);
    var stylesXml = await M.readText(zip, 'xl/styles.xml');
    var sb = new StyleBook(stylesXml);
    var res = sorted ? withRows(model, sorted.rowMap, function () { return buildSheet(sb, model, { scale: scale, sourceName: opts.sourceName }); }) : buildSheet(sb, model, { scale: scale, sourceName: opts.sourceName });
    await colourTrackerStatus(zip, loc, model, sb);

    var wbXml = loc.workbookXml, relsXml = loc.relsXml;
    var target = loc.sheets.filter(function (s) { return /^gantt/i.test(s.name); })[0], sheetIndex, sheetName;
    if (target) { sheetIndex = target.index; sheetName = target.name; zip.file(target.path, res.xml); }
    else {
      var n = 1; while (zip.file('xl/worksheets/sheet' + n + '.xml')) n++;
      var rid = 'rId' + (1000 + n), sid = loc.sheets.length + 100; sheetName = 'Gantt chart'; sheetIndex = loc.sheets.length;
      zip.file('xl/worksheets/sheet' + n + '.xml', res.xml);
      relsXml = relsXml.replace('</Relationships>', '<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/></Relationships>');
      wbXml = wbXml.replace('</sheets>', '<sheet name="' + sheetName + '" sheetId="' + sid + '" r:id="' + rid + '"/></sheets>');
      var ct = await M.readText(zip, '[Content_Types].xml');
      ct = ct.replace('</Types>', '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
      zip.file('[Content_Types].xml', ct); zip.file('xl/_rels/workbook.xml.rels', relsXml);
    }
    // open on the Gantt tab; give it print titles
    wbXml = /\bactiveTab="/.test(wbXml) ? wbXml.replace(/\bactiveTab="\d+"/, 'activeTab="' + sheetIndex + '"') : wbXml.replace(/<workbookView\b/, '<workbookView activeTab="' + sheetIndex + '"');
    var dn = '<definedName name="_xlnm.Print_Titles" localSheetId="' + sheetIndex + '">\'' + sheetName + '\'!$A:$B,\'' + sheetName + '\'!$8:$9</definedName>';
    wbXml = wbXml.replace(new RegExp('<definedName name="_xlnm.Print_Titles" localSheetId="' + sheetIndex + '">[^<]*</definedName>'), '');
    if (/<definedNames>/.test(wbXml)) wbXml = wbXml.replace('</definedNames>', dn + '</definedNames>');
    else wbXml = wbXml.replace('</sheets>', '</sheets><definedNames>' + dn + '</definedNames>');
    // new formulas are not in the calc chain: drop it (Excel rebuilds it) and ask for a full recalculation on open
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
      var rel2 = (await M.readText(zip, 'xl/_rels/workbook.xml.rels')).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, '');
      zip.file('xl/_rels/workbook.xml.rels', rel2);
      var ct2 = (await M.readText(zip, '[Content_Types].xml')).replace(/<Override\b[^>]*calcChain[^>]*\/>/, '');
      zip.file('[Content_Types].xml', ct2);
    }
    wbXml = /<calcPr\b/.test(wbXml) ? wbXml.replace(/<calcPr\b([^>]*?)\/>/, function (m0, a) { return '<calcPr' + a.replace(/\s*fullCalcOnLoad="[^"]*"/, '') + ' fullCalcOnLoad="1"/>'; }) : wbXml.replace('</definedNames>', '</definedNames><calcPr fullCalcOnLoad="1"/>');
    zip.file('xl/workbook.xml', wbXml);
    zip.file('xl/styles.xml', sb.toXml());
    // only one tab may be "selected"
    for (var i = 0; i < loc.sheets.length; i++) {
      if (i === sheetIndex) continue;
      var p = loc.sheets[i].path, x = await M.readText(zip, p);
      if (x && /tabSelected="1"/.test(x)) zip.file(p, x.replace(/\s*tabSelected="1"/, ''));
    }
    var out = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    return { bytes: out, rows: res.lastRow, cols: res.lastCol, items: res.lastData, patched: patched };
  }

  return { build: build, sortTracker: sortTracker, repairGroups: repairGroups, colourTrackerOnly: colourTrackerOnly, setCell: setNumberCell, SUBMITTAL_COL: SUBMITTAL_COL, layout: layout, palette: C, HEALTH: HEALTH, CODE: CODE };
});
