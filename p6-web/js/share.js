/* P6 Web – "Save as shareable HTML": packs the open project AND the current layout (columns, grouping, sort, filter, bars, timescale, windows,
   saved layouts…) into ONE self-contained HTML file. Whoever opens that file (no install, no internet) lands on the same project in the same layout.
   The offline build embeds a gzip copy of its own pristine source (#p6-src-gz) so the app can re-create itself with a project payload (#p6-embedded). */
(function (g) {
  'use strict';
  const P6 = g.P6, App = g.App;
  const B = (en, ar) => (P6.dir() === 'rtl' ? ar : en);
  const SKIP = ['user', 'portfolio', 'portfolios'];   // language and theme travel with the file
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function gunzip(u8) { const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter(); w.write(u8); w.close(); return new Response(ds.readable).text(); }

  /* ---- base page text (pristine app, without any payload) ---- */
  async function baseHtml() {
    const el = document.getElementById('p6-src-gz');
    if (el) { const b = el.textContent.trim(); const html0 = await gunzip(unb64(b)); return { html0, gz: b }; }
    // online: take the matching offline build published next to the app
    const url = 'offline/' + P6.offlineFile();
    let txt; try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); txt = await r.text(); } catch (e) { throw new Error(B('Could not fetch the offline build (' + url + '). Open the offline copy of the app and try again.', 'تعذّر تحميل النسخة الأوفلاين (' + url + '). افتح النسخة الأوفلاين من البرنامج وجرّب تاني.')); }
    const m = /<script type="text\/plain" id="p6-src-gz">([^<]*)<\/script>/.exec(txt);
    if (!m) throw new Error(B('The published offline build is too old to embed projects.', 'النسخة الأوفلاين المنشورة قديمة ومينفعش تضمّن مشاريع.'));
    return { html0: await gunzip(unb64(m[1].trim())), gz: m[1].trim() };
  }
  const safe = (s) => String(s).replace(/</g, '\\u003c').replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028').replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');

  App.exportShareHtml = async function () {
    const st = App.S, p = st && st.p; if (!p) return;
    try {
      if (st.dirty) await App.saveNowP();
      const cfg = JSON.parse(JSON.stringify(st.cfg)); SKIP.forEach((k) => delete cfg[k]);
      const payload = { v: 1, sid: 'shared-' + Math.random().toString(36).slice(2, 10), name: p.name, ver: P6.VERSION, date: new Date().toISOString(), layout: st.cfg.layoutName || '', project: JSON.parse(App.json(p)), cfg };
      const { html0, gz } = await baseHtml();
      const tag = '<script>App.boot();</script>', i = html0.lastIndexOf(tag); if (i < 0) throw new Error('boot tag not found');
      const out = html0.slice(0, i) + `<script type="text/plain" id="p6-src-gz">${gz}</script>\n<script type="application/json" id="p6-embedded">${safe(JSON.stringify(payload))}</script>\n` + html0.slice(i);
      const name = (p.name || 'project').replace(/[^\w؀-ۿ.-]+/g, '_') + '-P6Web-shared.html';
      App.download(name, out, 'text/html;charset=utf-8');
      App.toast(B('Saved ' + name + ' – anyone can open it in a browser and sees this project in this layout', 'تم حفظ ' + name + ' – أي حد يفتحه في المتصفح يشوف المشروع بنفس التمبلت'));
    } catch (e) { App.toast(String(e.message || e), true); }
  };

  /* ---- opening a shared file ---- */
  let shared = null;
  App.applySharedCfg = function () {
    const el = document.getElementById('p6-embedded'); if (!el) return;
    try { shared = JSON.parse(el.textContent); } catch (e) { shared = null; return; }
    if (!shared || !shared.project) { shared = null; return; }
    const c = App.cfg, keep = {}; SKIP.forEach((k) => { keep[k] = c[k]; });
    Object.assign(c, shared.cfg, keep);
    c.show = Object.assign({ base: true, crit: true, rels: true, labels: true, float: false, today: true, spot: false }, c.show);
    c.filter = Object.assign({ text: '', mode: 'all' }, c.filter);
    c.wins = (c.wins && c.wins.length) ? c.wins : ['activities'];
  };
  App.consumeShared = function () {
    if (!shared) return null; const sp = shared; shared = null;
    const p = sp.project; p.id = sp.sid; p.xer = null; p.name = p.name || sp.name;
    setTimeout(() => App.toast(B('Shared project "' + sp.name + '"' + (sp.layout ? ' · layout: ' + sp.layout : '') + ' – opened with the sender\'s layout', 'مشروع مشارَك "' + sp.name + '"' + (sp.layout ? ' · التمبلت: ' + sp.layout : '') + ' – اتفتح بنفس تمبلت المرسل')), 600);
    return p;
  };
})(window);
