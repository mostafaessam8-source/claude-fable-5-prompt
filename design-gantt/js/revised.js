/* Revised Detailed Design Submission Schedule — NSR Mitigation Measures, Phase 2 (19 culverts), issued 12-Dec-2026.
 * Source: Design Submission Schedule_NSR P2_20261212.pdf (replaces the 10-Nov-2026 issue). `actual` = date the line really went in when it differs from the planned date. Dates are ISO (YYYY-MM-DD). */
(function (root) {
  var O = 'Open Cut', R = 'To be Re-submitted', U = 'Under SAR Review';
  var GEO = 'Subject to completion of additional requested geotechnical investigation';
  root.REVISED = {
    title: 'Revised Detailed Design Submission Schedule — Phase 2 Culverts (19 No’s)',
    project: 'NSR Mitigation Measures - Phase 2',
    issued: '2026-12-12',
    reviewDays: 15, // SAR review period assumed where the Tracker has no usable Approval Date (the Tracker's own rows use 14–16 days)
    items: [
      { sr: 1, name: 'ZRL 323+075', rev: 'B0', sub: '2026-11-20', actual: '2026-11-28', method: O, shutdown: 'TBD', status: U },
      { sr: 2, name: 'ZRL 323+675', rev: 'B0', sub: '2026-11-20', actual: '2026-12-01', method: O, shutdown: 'TBD', status: U },
      { sr: 3, name: 'ZRL 441+750', rev: 'B0', sub: '2026-11-27', actual: '2026-12-03', method: O, shutdown: 'TBD', status: U },
      { sr: 4, name: 'ZRL 622+669.50', rev: 'B0', sub: '2026-11-27', actual: '2026-12-05', method: O, shutdown: 'TBD', status: U },
      { sr: 5, name: 'ZRL 635+825', rev: 'B0', sub: '2026-12-18', actual: '2026-12-10', method: O, shutdown: 'TBD', status: U },
      { sr: 6, name: 'ZRL 322+150', rev: 'C0', sub: '2026-12-18', actual: '2026-12-03', method: O, shutdown: 'TBD', status: U },
      { sr: 7, name: 'ZRL 4+275', rev: 'C0', sub: '2026-12-18', actual: '2026-12-01', method: 'Headwall Increase', shutdown: 'TBD', status: U },
      { sr: 8, name: 'ZRL 24+525 ~ 24+701', rev: 'D0', sub: '2026-12-18', actual: '2026-12-01', method: 'Concrete Channel', shutdown: 'TBD', status: U },
      { sr: 9, name: 'ZRL 274+361', rev: 'B0', sub: '2026-12-25', method: O, shutdown: 'TBD', status: R },
      { sr: 10, name: 'ZRL 630+086', rev: 'B0', sub: '2027-01-01', method: O, shutdown: 'TBD', status: R },
      { sr: 11, name: 'ZRL 630+571.5', rev: 'B0', sub: '2027-01-01', method: O, shutdown: 'TBD', status: R },
      { sr: 12, name: 'ZRL 322+400', rev: 'B0', sub: '2026-12-25', method: O, shutdown: 'TBD', status: R },
      { sr: 13, name: 'ZRL 3+500', rev: 'C0', sub: '2026-12-25', method: O, shutdown: 'TBD', status: R, critical: 'Subject to Approval of RFI # 10' },
      { sr: 14, name: 'ZRL 317+425', rev: 'C0', sub: '2027-01-01', method: O, shutdown: 'TBD', status: R, critical: 'Subject to Approval of RFI # 11' },
      { sr: 15, name: 'ZRL 317+475', rev: 'C0', sub: '2027-01-01', method: O, shutdown: 'TBD', status: R, critical: 'Subject to Approval of RFI # 11' },
      { sr: 16, name: 'ZRL 3+700', rev: 'B0', sub: '2027-01-08', method: O, shutdown: 'TBD', status: R, critical: GEO },
      { sr: 17, name: 'ZRL 3+750', rev: 'B0', sub: '2027-01-08', method: O, shutdown: 'TBD', status: R, critical: GEO },
      { sr: 18, name: 'RHL 197+725', rev: 'B0', sub: '2027-01-15', method: O, shutdown: 'TBD', status: R, critical: GEO },
      { sr: 19, name: 'RHL 191+650', rev: 'B0', sub: '2027-01-15', method: O, shutdown: 'TBD', status: R, critical: GEO }
    ]
  };
})(typeof self !== 'undefined' ? self : this);
