const pptxgen = require("pptxgenjs");
const fs = require("fs");
const T = require("./sar_theme.js");
const L = require("./sar_layouts.js");
const C = T.C;
const M = JSON.parse(fs.readFileSync("./bl02_model.json", "utf8"));
const K = {}; M.tasks.forEach(t => K[t.code] = t);
const b64 = (p, mime) => `${mime};base64,` + fs.readFileSync(p).toString("base64");
const logo = b64("sar-logo.png", "image/png"), logoWhite = b64("sar-logo-white-ar.png", "image/png"), photo = b64("photo-platform.jpg", "image/jpeg");
const pres = new pptxgen(); pres.layout = "LAYOUT_WIDE"; pres.title = "Independent Competent Person (ICP) - Role in the Zulfi Train Station Project"; pres.author = "Saudi Arabia Railways (SAR)";
const S = L.init(pres, { logo, logoWhite, logoRatio: 420 / 127 });
const F = T.F_EN;
const TX = (o = {}) => Object.assign({ fontFace: F, margin: 0, isTextBox: true, color: C.black }, o);
const ANIM = {}; let page = 0;
function step(list, gap) { if (gap) list[0].gap = gap; (ANIM[page] = ANIM[page] || []).push(list); }
const BC = "Zulfi Train Station | Independent Competent Person (ICP)";
function content(title, sub) { const s = pres.addSlide(); page += 1; S.content(s, { titleText: title, sub, breadcrumb: BC, page }); return s; }
const sq = (s, x, y, w, h, fill, name, line) => s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: fill }, line: { color: line || fill, width: line ? 0.75 : 0 }, objectName: name });
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fd = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MN[m - 1]} ${String(y).slice(2)}`; };
const E = (c) => fd(K[c].ef);
const NTP = Date.parse("2026-11-01"); const mo = (iso) => (Date.parse(iso) - NTP) / 864e5 / 30.4375;
const NOTE = "Dates are from programme BL02 and assume a Notice to Proceed on 1 Nov 2026, which is not yet confirmed; they move with it.";
const note = (s, t, y = 6.58) => { s.addText(t, TX({ x: 0.85, y, w: 11.75, h: 0.32, fontSize: 10, color: C.slate, valign: "top", objectName: "note" })); step([{ name: "note", fx: "fade" }]); };
const card = (s, id, x, y, w, h, fill, bar) => { sq(s, x, y, w, h, fill, id + "_bg", C.coolGray); if (bar) sq(s, x, y, w, 0.07, bar, id + "_bar"); return [{ name: id + "_bg", fx: "wipe" }].concat(bar ? [{ name: id + "_bar", fx: "wipe" }] : []); };
const txt = (s, id, t, o) => { s.addText(t, TX(Object.assign({ objectName: id }, o))); return { name: id, fx: "fade" }; };
const bullets = (arr, o = {}) => arr.map((t, k) => ({ text: t, options: Object.assign({ bullet: { code: "25A0", indent: 14 }, breakLine: k < arr.length - 1, paraSpaceAfter: 6 }, o) }));

// ===================================================== 1 COVER
{
  const s = pres.addSlide(); page += 1;
  S.cover(s, { photo, titleText: "Independent Competent Person (ICP)", subtitle: "Role in the Zulfi Train Station Project", meta: "Contract clause 18 | what the ICP does, where it steps in, and what we need to decide" });
  step([{ name: "t:Independent Competent Person (ICP)", fx: "fade" }]); step([{ name: "t:Role in the Zulfi Train Station Project", fx: "fade" }]);
  step([{ name: "t:Contract clause 18 | what the ICP does, where it steps in, and what we need to decide", fx: "fade" }]);
  s.addNotes("This deck explains the role of the Independent Competent Person required by clause 18 of the Scope of Works. The contract names the appointment; the detailed duties come from the TGA guidance, which was not available, so the duties shown are the standard role mapped to our programme and are proposals to confirm.");
}

// ===================================================== 2 WHAT THE ICP IS
{
  const s = content("What the ICP is", "An independent safety check on the design, the change process and the construction");
  const pts = [["Independent", "Not part of the contractor's design or construction team, and not a subcontractor or supplier of it."], ["Competent", "Has the railway and safety expertise to judge the work: civil and building, track, signalling and telecom, systems."], ["Gives an opinion", "Reports whether the design and the work are safe. SAR and TGA decide; the ICP does not approve or replace SAR."]];
  pts.forEach((p, i) => {
    const y = 1.95 + i * 1.5, id = `pt${i}`;
    step(card(s, id, 0.85, y, 6.5, 1.35, C.tint05, C.blue));
    step([txt(s, id + "h", p[0], { x: 1.05, y: y + 0.17, w: 6.1, h: 0.38, fontSize: 17, bold: true, color: C.blue, valign: "middle" }), txt(s, id + "t", p[1], { x: 1.05, y: y + 0.6, w: 6.1, h: 0.7, fontSize: 12.5, valign: "top" })], 300);
  });
  step(card(s, "ct", 7.65, 1.95, 4.95, 2.35, C.blue));
  step([txt(s, "cth", "What the contract says", { x: 7.9, y: 2.07, w: 4.5, h: 0.36, fontSize: 15, bold: true, color: C.white, valign: "middle" }),
        txt(s, "ctt", "Clause 18, TGA Requirements: the Bidder shall implement the relevant TGA guidance, including Management and Control of Change, Appointment of an Independent Competent Person, and Safe Design and Construction.", { x: 7.9, y: 2.5, w: 4.5, h: 1.7, fontSize: 12.5, color: C.white, valign: "top" })]);
  step(card(s, "tg", 7.65, 4.45, 4.95, 1.85, C.yellow));
  step([txt(s, "tgh", "To confirm", { x: 7.9, y: 4.55, w: 4.5, h: 0.32, fontSize: 14, bold: true, valign: "middle" }),
        txt(s, "tgt", "The contract names the appointment only. The detailed duties, the review times and the formal status of the ICP come from the TGA guidance, which was not in the files received. The duties in this deck are the standard role mapped to our programme.", { x: 7.9, y: 4.9, w: 4.5, h: 1.35, fontSize: 11.5, valign: "top" })]);
  note(s, "Source: Scope of Works clause 18 and clauses 24 and 25 (Safe by Design, RAM).");
  s.addNotes("Three words describe the role: independent, competent, opinion. The ICP is a safety check, not an approver.");
}

// ===================================================== 3 THREE LINES
{
  const s = content("Three lines of assurance", "The ICP sits beside the contractor's quality control and SAR's review, not in place of them");
  const cols = [
    ["Contractor QA/QC", C.slate, "Checks its own work", ["Quality plan, ITPs and inspections", "Material and workmanship checks", "Non-conformance reports", "Design checks before submission (IDC/IDR)"]],
    ["SAR as employer", C.black, "Reviews and approves", ["Design at each gate: Concept, Preliminary, Detailed / IFC", "Material and method submittals", "Possession, work permit and Taking-Over", "Decides, with TGA where it applies"]],
    ["ICP", C.blue, "Independent safety opinion", ["Reviews hazard analysis and the safety case", "Verifies the design is safe before IFC", "Witnesses critical works and tests", "Issues the final verification report"]],
  ];
  const w = 3.8, g = 0.175;
  cols.forEach((c, i) => {
    const x = 0.85 + i * (w + g), id = `ln${i}`;
    sq(s, x, 1.95, w, 0.8, c[1], id + "_h");
    s.addText([{ text: c[0], options: { bold: true, fontSize: 17, breakLine: true } }, { text: c[2], options: { fontSize: 11.5 } }], TX({ x: x + 0.15, y: 1.95, w: w - 0.3, h: 0.8, color: C.white, valign: "middle", objectName: id + "_ht" }));
    sq(s, x, 2.75, w, 2.6, C.white, id + "_b", C.coolGray);
    s.addText(bullets(c[3]), TX({ x: x + 0.2, y: 2.9, w: w - 0.4, h: 2.35, fontSize: 12, valign: "top", objectName: id + "_l" }));
    step([{ name: id + "_h", fx: "wipe" }, { name: id + "_ht", fx: "fade" }, { name: id + "_b", fx: "wipe" }, { name: id + "_l", fx: "fade" }], 350);
  });
  const flow = ["Contractor submits", "SAR reviews", "ICP gives an independent opinion", "SAR and TGA decide"];
  flow.forEach((f, i) => {
    const x = 0.85 + i * 2.97, id = `fl${i}`;
    s.addShape(pres.ShapeType.rect, { x, y: 5.6, w: 2.8, h: 0.7, fill: { color: i === 2 ? C.blue : C.tint10 }, line: { color: i === 2 ? C.blue : C.tint10, width: 0 }, objectName: id });
    s.addText(f, TX({ x: x + 0.08, y: 5.6, w: 2.64, h: 0.7, fontSize: 12.5, bold: true, align: "center", valign: "middle", color: i === 2 ? C.white : C.black, objectName: id + "t" }));
    step([{ name: id, fx: "wipe" }, { name: id + "t", fx: "fade" }], 300);
  });
  note(s, "Sequence is the proposed working arrangement; to be confirmed with SAR and TGA.");
  s.addNotes("The contractor's QA/QC checks its own work. SAR reviews as employer. The ICP is a third, independent check that reports whether the work is safe.");
}

// ===================================================== 4 WHERE THE ICP STEPS IN
{
  const s = content("Where the ICP steps in", "One activity at every stage that carries a safety risk");
  const rows = [
    ["Mobilisation", "Reviews the safety plan and risk process", "Review comments", "TG-0050"],
    ["Concept", "Checks the concept safety inputs before Gate 1", "Check note", "TG-0120"],
    ["Preliminary", "Reviews the safety case and risk register before Gate 2", "Review report", "TG-0230"],
    ["Detailed design", "Verifies hazards are closed to ALARP before Gate 3", "Design verification statement", "TG-0430"],
    ["Construction", "Witnesses critical works at agreed hold points", "Hold and witness records", "TG-0730"],
    ["Testing", "Witnesses system and integration tests and trial running", "Witness record", "TG-0810"],
    ["Close-out", "Issues the final verification report for the safety assessment", "Final verification report", "TG-0820"],
  ];
  const H = (t, al = "left") => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.blue }, fontFace: F, fontSize: 11, align: al, valign: "middle" } });
  const body = rows.map((r, i) => {
    const f = i % 2 ? C.tint05 : C.white, o = (al, e = {}) => Object.assign({ fill: { color: f }, color: C.black, fontFace: F, fontSize: 10.5, align: al, valign: "middle" }, e);
    const k = K[r[3]], loe = k.type === "TT_LOE";
    return [{ text: r[0], options: o("left", { bold: true, color: C.blue }) }, { text: r[1], options: o("left") }, { text: r[2], options: o("left") }, { text: loe ? `${fd(k.es)} to ${fd(k.ef)}` : fd(k.ef), options: o("center", { bold: true }) }, { text: loe ? "LOE" : String(k.tf), options: o("center", { bold: true, color: !loe && k.tf <= 30 ? C.red : C.black }) }];
  });
  s.addTable([[H("Stage"), H("What the ICP does"), H("Output"), H("Date", "center"), H("Float (d)", "center")], ...body], { x: 0.85, y: 1.9, w: 11.75, colW: [1.7, 4.55, 2.55, 2.0, 0.95], rowH: 0.5, border: { pt: 0.5, color: C.coolGray }, objectName: "tbl" });
  step([{ name: "tbl", fx: "wipe" }]);
  note(s, NOTE + " ICP durations are proposals. Float in calendar days, red when 30 days or less.", 6.5);
  s.addNotes("Each stage has one ICP activity in the programme (WBS 09). The early ones have float; the testing and final verification steps have 2 to 4 days because they sit just before Taking-Over.");
}

// ===================================================== 5 ICP ON THE PROGRAMME
{
  const s = content("ICP on the programme", "Seven ICP activities, plus the appointment steps before them");
  const lx = 0.85, lw = 4.0, x0 = lx + lw + 0.1, x1 = 12.55, W = (x1 - x0) / 26, y0 = 2.0, rh = 0.4;
  sq(s, x0, y0 - 0.32, x1 - x0, 0.28, C.tint10, "ruler");
  for (let m = 1; m <= 26; m++) s.addText(String(m), TX({ x: x0 + (m - 1) * W, y: y0 - 0.32, w: W, h: 0.28, fontSize: 9, align: "center", valign: "middle" }));
  s.addText("Month from NTP", TX({ x: lx, y: y0 - 0.32, w: lw, h: 0.28, fontSize: 10, bold: true, color: C.blue, valign: "middle", objectName: "mh" }));
  step([{ name: "ruler", fx: "wipe" }, { name: "mh", fx: "fade" }]);
  const rows = [["ICP appointment: package, submission, acceptance", "TG-0010", "TG-2020", C.black], ["Review of safety plan and risk process", "TG-0050", "TG-0050", C.yellow], ["Check of concept safety inputs", "TG-0120", "TG-0120", C.yellow], ["Review of preliminary safety case", "TG-0230", "TG-0230", C.yellow], ["Design verification statement", "TG-0430", "TG-0430", C.yellow],
    ["Witness of critical works (level of effort)", "TG-0730", "TG-0730", C.slate], ["Witness of system tests and trial running", "TG-0810", "TG-0810", C.yellow], ["Final verification report", "TG-0820", "TG-0820", C.red]];
  rows.forEach((r, i) => {
    const y = y0 + i * rh, id = `r${i}`, a = K[r[1]], b = K[r[2]];
    sq(s, lx, y, x1 - lx, rh, i % 2 ? C.white : C.tint05, id + "g");
    s.addText(r[0], TX({ x: lx + 0.1, y, w: lw - 0.1, h: rh, fontSize: 10.5, valign: "middle", objectName: id + "l" }));
    const bs = x0 + mo(a.es) * W, be = x0 + (mo(b.ef) + 0.03) * W, bw = Math.max(be - bs, 0.09);
    sq(s, bs, y + 0.08, bw, rh - 0.16, r[3], id + "b");
    const fl = K[r[2]].tf, loe = K[r[2]].type === "TT_LOE";
    s.addText(loe ? "LOE" : `float ${fl} d`, TX({ x: Math.min(bs + bw + 0.06, 11.3), y, w: 1.3, h: rh, fontSize: 9, color: !loe && fl <= 30 ? C.red : C.slate, bold: !loe && fl <= 30, valign: "middle", objectName: id + "f" }));
    step([{ name: id + "g", fx: "fade" }, { name: id + "l", fx: "fade" }, { name: id + "b", fx: "wipe" }, { name: id + "f", fx: "fade" }], 280);
  });
  const gy = y0 + rows.length * rh + 0.05;
  [["Gate 1", 3], ["Gate 2", 6], ["Gate 3", 11]].forEach((g, i) => {
    s.addShape(pres.ShapeType.line, { x: x0 + g[1] * W, y: y0 - 0.04, w: 0, h: rows.length * rh + 0.04, line: { color: C.slate, width: 1, dashType: "dash" }, objectName: `gl${i}` });
    s.addText(g[0], TX({ x: x0 + g[1] * W - 0.4, y: gy, w: 0.8, h: 0.24, fontSize: 9.5, bold: true, align: "center", objectName: `gt${i}` }));
    step([{ name: `gl${i}`, fx: "wipe" }, { name: `gt${i}`, fx: "fade" }], 200);
  });
  const lg = [["Appointment chain", C.black], ["ICP review or check", C.yellow], ["Level of effort", C.slate], ["Close to the critical path", C.red]];
  lg.forEach((l, i) => { const x = 0.85 + i * 2.9; sq(s, x, 5.78, 0.18, 0.18, l[1], `lg${i}`); s.addText(l[0], TX({ x: x + 0.26, y: 5.72, w: 2.5, h: 0.3, fontSize: 10, valign: "middle", objectName: `lg${i}t` })); });
  step(lg.flatMap((l, i) => [{ name: `lg${i}`, fx: "fade" }, { name: `lg${i}t`, fx: "fade" }]));
  note(s, NOTE, 6.5);
  s.addNotes("The ICP checks sit just before each design gate, so a late ICP appointment would put the gates at risk. The last two items are the closest to the critical path.");
}

// ===================================================== 6 OUTPUTS AND INPUTS
{
  const s = content("What the ICP produces, and what it needs", "Clear inputs from the contractor, clear outputs for SAR");
  const cols = [
    ["The ICP needs from the contractor", C.slate, ["DEMP, safety plan and RAM plan", "Hazard identification and the risk register", "Preliminary safety case and hazard close-out report", "Construction safety plan, ITPs and the inspection plan", "Test procedures, test reports and the trial running report", "Access to drawings, calculations and the site"]],
    ["The ICP produces for SAR", C.blue, ["Independent assurance plan: scope and hold points", "Review comments and check notes at each stage", "Design verification statement before IFC", "Hold and witness records during construction", "Final verification report before the safety assessment"]],
  ];
  cols.forEach((c, i) => {
    const x = 0.85 + i * 5.93, id = `io${i}`;
    sq(s, x, 1.95, 5.82, 0.55, c[1], id + "_h");
    s.addText(c[0], TX({ x: x + 0.2, y: 1.95, w: 5.4, h: 0.55, fontSize: 15, bold: true, color: C.white, valign: "middle", objectName: id + "_ht" }));
    sq(s, x, 2.5, 5.82, 3.1, C.white, id + "_b", C.coolGray);
    s.addText(bullets(c[2], { paraSpaceAfter: 8 }), TX({ x: x + 0.2, y: 2.65, w: 5.42, h: 2.85, fontSize: 12.5, valign: "top", objectName: id + "_l" }));
    step([{ name: id + "_h", fx: "wipe" }, { name: id + "_ht", fx: "fade" }, { name: id + "_b", fx: "wipe" }, { name: id + "_l", fx: "fade" }], 400);
  });
  step(card(s, "hp", 0.85, 5.8, 11.75, 0.62, C.tint10, C.yellow));
  step([txt(s, "hpt", "Hold points: the work does not pass a hold point until the ICP has checked it. Which points are hold points, and which are witness points, is agreed in the construction safety plan.", { x: 1.05, y: 5.8, w: 11.4, h: 0.62, fontSize: 11.5, bold: true, valign: "middle" })]);
  note(s, "Outputs and hold points are the proposed arrangement; to be confirmed with SAR and TGA.", 6.58);
  s.addNotes("Inputs and outputs follow the safety documents the contract already requires: DEMP, safety plan, RAM plan, hazard analysis, safety case and risk register.");
}

// ===================================================== 7 APPOINTMENT
{
  const s = content("Appointing the ICP", "The first step on the programme, and the one the design gates depend on");
  const steps = [["Prepare the package", "7 days", "Scope of independent assessment, competence evidence, independence declaration", fd(K["TG-0010"].ef), "Contractor"], ["Submit to SAR / TGA", "2 days", "Submission of the package", fd(K["TG-0020"].ef), "Contractor"], ["SAR / TGA accept", "10 days", "Review and acceptance. Time to be confirmed", fd(K["TG-2020"].ef), "SAR / TGA"]];
  steps.forEach((a, i) => {
    const x = 0.85 + i * 3.97, id = `ap${i}`;
    step(card(s, id, x, 1.95, 3.8, 1.9, C.tint05, i === 2 ? C.red : C.blue));
    step([txt(s, id + "n", `${i + 1}  ${a[0]}`, { x: x + 0.15, y: 2.08, w: 3.5, h: 0.4, fontSize: 14.5, bold: true, color: C.blue, valign: "middle" }), txt(s, id + "d", `${a[1]} | ${a[4]}`, { x: x + 0.15, y: 2.5, w: 3.5, h: 0.3, fontSize: 11.5, bold: true, valign: "middle" }),
          txt(s, id + "t", a[2], { x: x + 0.15, y: 2.82, w: 3.5, h: 0.65, fontSize: 11, valign: "top" }), txt(s, id + "f", `Done by ${a[3]}`, { x: x + 0.15, y: 3.45, w: 3.5, h: 0.3, fontSize: 11, bold: true, color: C.blue, valign: "middle" })], 300);
  });
  step(card(s, "rq", 0.85, 4.1, 5.8, 2.3, C.white, C.blue));
  step([txt(s, "rqh", "What the ICP must show (proposed)", { x: 1.05, y: 4.22, w: 5.4, h: 0.34, fontSize: 14, bold: true, color: C.blue, valign: "middle" })]);
  s.addText(bullets(["Independence from the design, construction and supply teams", "Railway competence: civil and building, track, signalling and ETCS, MEP and fire", "Access to documents, drawings and the site", "A direct reporting line to SAR"], { paraSpaceAfter: 5 }), TX({ x: 1.05, y: 4.62, w: 5.4, h: 1.7, fontSize: 11.5, valign: "top", objectName: "rql" }));
  step([{ name: "rql", fx: "fade" }]);
  step(card(s, "qs", 6.8, 4.1, 5.8, 2.3, C.yellow));
  step([txt(s, "qsh", "For SAR and TGA to confirm", { x: 7.0, y: 4.22, w: 5.4, h: 0.34, fontSize: 14, bold: true, valign: "middle" })]);
  s.addText(bullets(["Who appoints and pays: the contractor or SAR", "Whether the ICP must be in place before the first design submission (assumed yes)", "TGA's time to accept the appointment", "One ICP or one per discipline"], { paraSpaceAfter: 5 }), TX({ x: 7.0, y: 4.62, w: 5.4, h: 1.7, fontSize: 11.5, valign: "top", objectName: "qsl" }));
  step([{ name: "qsl", fx: "fade" }]);
  note(s, NOTE, 6.58);
  s.addNotes("The appointment chain is 19 days: 7 to prepare, 2 to submit and 10 for acceptance, which is an assumption. The ICP checks before Gate 1 have 39 days of float, so a slip of more than about five weeks would reach the gate.");
}

// ===================================================== 8 RISKS AND DECISIONS
{
  const s = content("Risks and decisions", "What can go wrong with the ICP, and what we need decided");
  const risks = [["Late appointment", `ICP checks sit before each gate. The Gate 1 check has ${K["TG-0120"].tf} days of float.`], ["ICP review times not set", "No TGA or ICP review time is confirmed; all are proposals."], ["Thin float at the end", `Testing witness ${K["TG-0810"].tf} days, final report ${K["TG-0820"].tf} days: a slip in trial running reaches the critical path.`], ["Unclear scope", "Without agreed hold points, the ICP could slow construction or miss critical checks."]];
  s.addText("Risks", TX({ x: 0.85, y: 1.95, w: 5, h: 0.32, fontSize: 15, bold: true, color: C.blue, objectName: "rh" })); step([{ name: "rh", fx: "fade" }]);
  risks.forEach((r, i) => {
    const y = 2.4 + i * 1.0, id = `rk${i}`;
    step(card(s, id, 0.85, y, 5.85, 0.9, i % 2 ? C.white : C.tint05, C.yellow));
    step([txt(s, id + "t", [{ text: r[0] + ": ", options: { bold: true, color: C.blue } }, { text: r[1] }], { x: 1.05, y, w: 5.55, h: 0.9, fontSize: 11.5, valign: "middle" })], 280);
  });
  const dec = ["Decide who appoints the ICP, and confirm the appointment is in place before the first design submission.", "Confirm TGA's and the ICP's review times, so the programme can replace its proposals.", "Agree the hold and witness points in the construction safety plan.", "Name a SAR contact for the ICP, for access and for questions."];
  step(card(s, "dc", 7.0, 1.95, 5.6, 4.45, C.blue));
  step([txt(s, "dch", "Decisions requested", { x: 7.25, y: 2.05, w: 5.1, h: 0.4, fontSize: 16, bold: true, color: C.white, valign: "middle" })]);
  s.addText(bullets(dec, { paraSpaceAfter: 12 }), TX({ x: 7.25, y: 2.6, w: 5.1, h: 3.7, fontSize: 12.5, color: C.white, valign: "top", objectName: "dcl" }));
  step([{ name: "dcl", fx: "fade" }]);
  note(s, NOTE, 6.58);
  s.addNotes("Four decisions turn the proposals into agreed arrangements: who appoints, the review times, the hold points, and a SAR contact.");
}

// ===================================================== 9 END
{
  const s = pres.addSlide(); page += 1; S.endSlide(s, { text: "Thank You" }); step([{ name: "t:Thank You", fx: "fade" }]);
}
fs.writeFileSync("anim.json", JSON.stringify(ANIM));
pres.writeFile({ fileName: "stage.pptx" }).then(() => console.log("built " + page));
