---
name: design-review
description: Rules for the Design Review page in sar-cost-dashboard. It is the management dashboard of design submissions, built from the "Engineering Drawings" sheet ("Engineering Log") in each project's weekly report workbook (the same .rar / .zip as the progress photos). Use when design statuses are read or counted wrongly, a project's sheet is not picked up, the decisions / health rules or the layout need changing, or the user asks about "الديزاين", "Engineering Drawings", "Code A/B/C/D", "تحت المراجعة", "design review", "اعتماد المخططات".
---

# Design Review: Engineering Drawings → management dashboard

Code: `sar-cost-dashboard/assets/js/design.js` (`SARDesign`).
- Reading the sheet: `fromWorkbook`, called for every workbook in the archive by `SARPhotos.importFiles` (photos.js).
- Saving to table `Engineering_Drawings`: `applyDesign` in `handleFiles` (app.js). A new import replaces only the projects
  it contains.
- Page: id `design`, group Design. Styles: `.ds-*` in styles.css.

## Reading
- Sheet name: "Engineering Drawings" / "Engineering Log" / "Engineering Documents" (any sheet with "engineering" in the
  name as a fallback).
- Columns are found by their header text; if a header is missing, the usual place A–G is used: Report Date, Project
  Code, Category, Engineering Document Description, Submission Date, Status, Remarks (+ optional Delay by Days).
- Rows with no description and no category are skipped (formula-only rows).
- Dates may be Excel dates or text such as "15-7-2026" (day-month-year).
- The project is taken from the file name, not from the Project Code cell (some sheets carry a PO number there).

## Status buckets (`classify`)
- **D:** Code D / rejected.
- **C:** Code C / revise & resubmit / CRS received / withdrawn.
- **UR:** under (SAR) review / submitted / UR / pending.
- **B:** Code B / approved with comments.
- **A:** Code A.
- **AP:** approved / closed / "Approved Code A/B".
- **NR:** submitted but no status.
- **NS:** no submission date and no status.
- **X:** superseded / cancelled / descoped. Not counted.

How mixed wording is read:
- A status that starts with a review code ("C - Rejected", "D - Submission Incomplete", "Code B - …") takes that code,
  whatever words follow (ACC exports write "C - Rejected" for Code C).
- A status that names several disciplines takes the worst part.
- A generic status ("Approved", "Submitted to SAR", blank) takes a code written in the remarks.

## Counting
- One document = one description per project file. The latest submission is the current status; the number of dated
  rows is its submission count.
- A C / D document resubmitted later under a new title (same stage, title containing "resubmittal") is closed by that
  resubmission: it becomes X, and the resubmission's count goes up by one.
- Age = report date − submission date.
- SAR review target: selectable (default 14 days). "Beyond target" counts only Under-review documents.

## Health and decisions
- **Red:** C / D ≥ 25% of what was submitted (with at least 2 documents), or 3+ documents in review beyond twice the target.
- **Amber:** any C / D, any review beyond the target, or more than 25% not submitted yet.
- **Green:** otherwise.
- Decisions are listed per project, each with an owner (SAR / Contractor / Data):
  - review beyond the target
  - Code D
  - Code C
  - 3+ submissions and still not approved
  - more than 25% not submitted
  - submitted with no status

## Layout (user asked for a focused page: no repeated figure, no long repeated sentences)
0. **Section bar** (`ds-nav`, sticky): Overview · Projects (n) · Chase SAR (n) · Chase the contractor (n) · All documents
   (n). It jumps to ids `ds-ov`, `ds-proj`, `ds-csar`, `ds-ccon`, `ds-reg`; "All documents" also opens the register.
   The part on screen is marked (IntersectionObserver, disconnected with the page).
1. **Scope line + five tiles:** documents, approved %, with SAR (late, average), with the contractor (D / C / not
   submitted), longest SAR review. The last one opens the document.
2. **Projects table** (`ds-mx ds-cmp`), compact, one line per project, worst first:
   - columns: health dot, "▸ code name" (one line, ellipsis), status bar (`ds-sbar`)
   - a click on the row opens its details in place (`expand`, open rows kept in `st.open`): health and why, approved /
     with SAR (late) / longest / with contractor, the decisions with their actions, a mini bar per package (click →
     documents), and the buttons "Filter the page to …" and "All details & documents ›" (`projModal`)
   - a click on a coloured segment filters the page to project + status
   - with one project selected, the rows are its packages (click → list)
3. **Chase lists:** longest with SAR / returned C / D. Same project + status + submission day are grouped into one line,
   named by the shared title start.
4. **Register:** folded `<details>`, drawn on first open.

Removed on purpose (they repeated other blocks): the old 7-section nav, status doughnut, who-acts chart, health box, separate
scorecard, decisions list, review-time-by-project, contractor-by-project and submissions-count charts, and (later) the SAR-wait ageing and submissions-per-month charts.
Don't add them back. Note the class name `ds-sbar`: `ds-bar` was once a filter-bar class with gaps.

## Click = filter the page
- `pick(patch, e)` sets the page filters (`f.proj` / `status` / `age` / `month`) to what was clicked. Ctrl / ⌘ + click
  adds or removes values; clicking the same thing again clears it.
- What filters the page:
  - overview cards
  - status-bar segments (project + status) and the "Filter the page to …" button in an opened row
  - decisions (`decFilter`)
- What opens details instead:
  - the oldest-in-review card
  - document lists and rows
  - a projects-table row (opens in place) and its "All details & documents ›" button
  - package rows (one project selected)
- **Project codes on the y axis:** they filter by the project (`axisClicks(box, fn)`), on the project, review-time and
  contractor charts. Chart.js calls `onClick` only inside the plot area, so these clicks are listened to on the chart
  box.
- **Bar clicks:** use `hit(e, els, c)` to get the segment under the pointer. Chart.js bar charts report every segment of
  the bar, first one first.

## When changing it
- Keep the Excel format unchanged, and keep project data out of code, comments and this file (public repository).
- Test with the real weekly report archive: import it on Data Import (the log lists the design rows per file), then
  dump `SARDesign.model(SARApp.D, 14)` and read the status → bucket table for misreads. Screenshot the page at 1440 and
  390 px, for the portfolio and for one project.
- Then run `npm run release` in `sar-cost-dashboard`, commit with the session trailers, and push to the working branch.
