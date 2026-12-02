# SAR Possession Progress Tracker (web)

Import a possession tracker workbook, fill in the site-layout facts (optionally with Claude), review
the report on screen, then export a live-formula workbook for site engineers. Everything runs in the
browser; the only server piece is a tiny proxy that keeps the Anthropic key secret.

## Use it

1. **Choose the tracker `.xlsx`** (top bar). Only the `Data Input` sheet is read; every figure is recomputed.
2. **Report** tab: cover + one page per location. Change the possession window and report cut-off in the
   bar above the report (one place). *Print / PDF* gives one A4 landscape page per location.
3. **Site layout** tab: edit cells / chainage / lines / OTMP / station, or paste text and press
   *Ask Claude* — you get a diff and accept per location; nothing is overwritten silently.
4. **Export to Excel**: Report, Site Layouts and Data Input sheets, live formulas, validation prompts,
   header notes, sheet protection (only input cells unlocked). It re-imports into this app unchanged.

The project is kept in this browser's `localStorage` (use *Clear* to drop it).

## Rulers
Two rulers follow the pointer on each location page (screen only): a **horizontal** one highlights the activity's row across the table and
the Gantt, and a **vertical** one highlights the Gantt column under the pointer with its time (a black label over the header), or the table column
under the pointer. Together they form a crosshair. Both are positioned from the layout constants, so they are exact at any page zoom.

## Editing an activity and its links
On the Report tab, **click any activity**: a panel opens with two tabs.
- **Baseline (plan)**: name and duration; the **predecessor** (choose it from the earlier activities, set the relationship FS/SS/FF/SF and the lag, open it);
  and the **successors** (edit their relationship and lag, open or **Unlink** them, or link another activity so it follows this one).
- **Actual**: baseline against actual for start, finish and duration with the difference in hours; the actual start/finish (date and time), % complete
  and remarks; quick actions (*started at the cut-off / as planned*, *finished at the cut-off / as planned (100 %)*, *clear*); and a plain-words warning
  when the dates make no sense (the engine then flags the row and counts it as 0 %). Clicking the **actual (A) bar** in the Gantt opens this tab.

Every change recomputes the plan and the forecast and updates the table, the Gantt and the summary immediately; it is saved in the browser and
exported to Excel. *Set the lag to keep the start I opened it with* re-links without moving the date; *Unlink* and *Link another
activity* also keep the date (they set the lag for you; change it to 0 to make the activity follow). A predecessor must be an
earlier activity (smaller number). Esc closes the panel.
**On every screen the panel does not open by itself**: tapping an activity only selects it, and the amber **Activity ▸ #n** button in the top bar opens the panel (✕ / Esc close it, the selection stays).

## Editing on the Gantt
The **planned (P) bar** of each activity can be edited directly (screen only; the ruler follows the pointer):
- **Move**: drag the bar left/right (in whole columns, one hour at the default span). The lag changes (with no predecessor the lag is the start), so
  everything that follows moves with it.
- **Duration**: drag the bar's **right edge** to move the finish (start stays) or its **left edge** to move the start (finish stays). Minimum 15 min.
  For *finish-to-finish* / *start-to-finish* links the lag is what fixes the finish, so the handles adjust the lag and duration to keep the other end still.
- **Link**: hover a bar to see a dot outside each end; drag from a dot to a dot (or onto the bar) of another activity. The earlier activity is always the
  predecessor, so it works in either direction; finish→start = FS, start→start = SS, finish→finish = FF, start→finish = SF. The successor keeps its
  planned start (the lag is set for you).
- **Show links** (settings bar) draws an arrow for every predecessor link. Everything updates the table, forecast and summary live.
- **Actual bar** (the lower bar of a row that has an actual start): drag it to move the actual dates, its left edge for the actual start, its right edge for the
  actual finish. Dragging the right edge of work still in progress sets a finish (100 %). Create the first actual with the Actual tab's quick actions.
- **Add / delete**: **+ Add activity** (grey bar of each location page) appends an activity that follows the last one and opens its panel; **Delete this activity**
  (Baseline tab) removes one — whatever followed it is unlinked and keeps its planned start. Numbers are row slots, so nothing is renumbered; adding past the
  workbook's row count lengthens every location block in the export. A very long location gets smaller rows on its page.
- **Activities tab** (next to Report): one location's activities as an editable list — rename, duration, predecessor/relationship/lag in place; tick rows
  (Shift-click = range) to **delete, duplicate or move several at once** (▲/▼); drag the ⠿ handle to **reorder** (a ticked block moves together); **+ Add /
  Insert below**. On the Report, drag a row's number to reorder and click the name of the selected row (or double-click) to rename it.
- **Type the planned dates** (panel Baseline tab, and the Planned start / finish columns of the Activities tab): the predecessor and relationship stay and the **lag is
  recomputed** so the link gives exactly the date you typed. A new finish also sets the duration (the start does not move); with no predecessor the lag is the start.
- **Copy table (formulas)** puts *live Excel formulas* on the clipboard: paste it with its top-left cell at the chosen cell (A1 by default, in an empty sheet) and the planned dates follow
  the same rules as the app (predecessor, FS/SS/FF/SF, lag, duration). Change a duration, lag, predecessor or relationship in Excel and **every date after it moves** — no manual date work.
  Helper columns M–O (start/finish in hours, predecessor row) and the possession start (Q1) sit to the right; leave them. The formulas use OFFSET/MATCH/TEXT (no circular references); verified
  against the app with LibreOffice. *Copy values* gives plain text instead. When you copy the edited table back, the dates Excel computed are recognised as consequences, not as typed dates.
- **Edit in Excel, paste back** (Activities tab → *Copy table* / *Paste table…*, in the contractor copy too). *Copy table* puts the location's table on the clipboard (tab-separated, header row first:
  #, Activity, Duration, Follows, Rel, Lag, Planned start/finish, Actual start/finish, % complete, Remarks). Paste it into any Excel sheet, edit freely (rename, add or delete rows, reorder, change
  links / lag / actuals / remarks, type planned dates), select the whole table **with its header row**, copy, and *Paste table…*: a live preview lists every change; Apply is one Undo step.
  Rows are matched by **#**; row order = activity order; a row with a blank or unknown # is a new activity; “Follows” refers to the # values in your table; activities missing from the paste are
  deleted (untick the box to keep them). Typed planned dates move the lag/duration (the link stays) unless the same row's duration/link was edited. Dates are read as Excel shows them
  (`16-Oct-2026 01:30`, `10/16/2026 1:30 PM`, `2026-10-16 01:30`, serial numbers; day/month order is guessed from the table). Columns may be reordered or left out.
- **New project from scratch** (header **+ New project**): project name, possession start and duration, and the first location (code, chainage, cells / pipes). It opens on the Activities tab with one starter activity; add the rest there (or paste a table from Excel).
- **No Excel needed to start.** Header **Open update / project (.json)** opens the contractor's update file (or a project saved with **Save project (.json)**) directly as the project; the Excel tracker is only the small "new from Excel tracker" link for a brand-new project.
- **Contractor round trip.** Updates come only from the offline copy (below), never from Excel: header **Import contractor update** takes its `.json`; the file is compared with the current project and every changed activity is listed (was → now, plan changes in red);
  tick what to take (activities, and corrected site layouts), Apply (one Undo step). Activities are matched by name (then number); locations by name or code; link fields are skipped if the numbering differs.
  Other edits you made in the app are never overwritten by *Apply selected*. Added / removed / reordered activities and locations and changed settings are listed under **Structure and settings changed** and are taken with **Take the contractor's version** (replaces the project; Undo restores yours).
- **Offline copy for the contractor** (header button): one `.html` file with the whole app and the project inside. The contractor opens it with a double-click (no internet, nothing
  to install), fills in actuals / % / remarks (Actual tab, or drag the lower bar), and presses **Save update for SAR**, which saves this very site, with his updated project inside, as one `…_UPDATED.html` file (it also opens by double-click as a working site). The copy has **no Excel export**,
  no import and no settings. It has three tabs, **Report**, **Activities** and **Site layout**, and **everything about the plan is editable there** (add / delete / reorder activities and locations, duration, predecessor, relationship, lag, planned dates, settings, cells / pipes…; no Claude fill); his work is kept in his browser per file. Send the saved `.html` back and use **Import contractor update** (it takes that `…_UPDATED.html` (or a `.json`) — updates are never read from Excel) to review and apply it. Only available from the built site (GitHub Pages), not the dev server.
- **Column widths and row heights, like a spreadsheet** (report table, Activities table, the contractor copy and the mobile viewer). Drag the right edge of a column header (double-click it: autofit), type widths in **Column widths…**, or **click / tap a cell**: round handles appear around it — **left / right** for its column (the right one widens / narrows; the left one moves the line to the left neighbour) and **top / bottom** for its row's height (the bottom one: drag down = taller, double-click = automatic; the top one moves the line to the row above). A header cell gives the column handles only. Widths and heights are saved with the project; wider columns make the page wider and taller rows make it taller (printing scales it to the paper); both carry over to the exported Report sheet; *Reset column widths* / *Reset row heights* in the settings bar put everything back. In the viewer the changes last for the session.
- The contractor copy is the same app (built from the version deployed when you press the button), so it has every feature above — column handles and widths, rulers, arrows, copy / paste table, sticky top bar, mobile layout, the logo — and also **Report for mobile (view only)**; it only lacks Excel export, import, new project, Clear and Claude fill. **A copy made earlier does not change: make a new one after each update of the site.**
- **Remarks** are a column of each location's report table (long ones are also written out in full under the table; both print), in the Activities tab (editable) and the panel's Actual tab; in the exported workbook they
  are the REMARKS column of Data Input and a **Remarks column in the Report table** and a **REMARKS line under each Report page**, built live from that column.
- **Length** of each culvert (Site layout tab → Length, e.g. `24 m`): shown on the schematic card, in the report title and header bar, the cover, in the exported workbook (Site Layouts column N, Report strip) and in the scope line (`Length 24 m`); contractor corrections of it come back in the update.
- **Prepared by** and the **cut-off mode** are in the settings bar: the cut-off (data date) is either **Manual** (a date you type, or “= start”) or **Now (live)**, which is the clock (like Excel's `=NOW()`), refreshed every 30 s while the app is open; it is exported as `=NOW()`. The cover shows “(cut-off = now, live)”.
- **SAR logo**: the official bilingual logo (as supplied in the CRP2 sheet) sits on white at the top of the cover, at the foot of every location page, and in the exported Report sheet under the cover title (row 6). It is embedded (`src/brand/logo.ts`), so the offline copy has it too; keep its clear space and never recolour or stretch it.
- **Report table, like a spreadsheet**: drag the right edge of any column header to change its width (the edge shows as a light line; **double-click it: autofit** to the longest text, like Excel; *Reset column widths* in the settings bar); the page keeps its A4 width while the Gantt can stay at least 8.5 px per hour-column; beyond that the **page grows wider** (the Gantt keeps its size) and printing scales it to fit the paper. **Column widths…** in the settings bar lets you type the width (px) of every column. The widths also carry over to the exported Report sheet. Widths are saved with the project. Cells can be typed in directly — click a row to select it, then click (or double-click) the cell: **Activity**, **Dur BL** (baseline duration), **Dur Actual** (typing it sets the actual finish from the actual start), **Planned Finish** (the start stays, the duration changes), **Act. %** and **Remarks**. Status, forecast, variance and plan % are calculated. The Excel Report has *Dur BL* / *Dur Actual* columns too.
- **Report for mobile (view only)** (header button): one `.html` file with the report only, to send to phones or tablets. One page per screen (the cover, then each location), scaled to fit; **Prev / Next** buttons, a page picker, swipe left/right and the arrow keys; **Full screen** / **Exit full screen** (the browser's own where it exists; on an iPhone, which has none, a bar-less mode). In full screen the bar fades after 3 s (tap to bring it back) and a small ✕ stays in the corner. **Zoom like a PDF** (also in full screen): pinch with two fingers, drag to move around the zoomed page, double-tap to zoom in (again: back), mouse wheel on a computer; **Fit** returns to the whole page. **Rulers on a tap**: tap anywhere in the table or the Gantt and the row, the table column and the Gantt time under the finger are highlighted (the same rulers the mouse gives). Swipes turn the page only while the page is not zoomed. Nothing in it can be edited; a live cut-off (Now) keeps moving.
- **Top bar and tabs stay on screen** while you scroll (they shrink to a compact strip). **On a phone** (narrower than 800 px) the menu collapses behind ☰, the tabs scroll sideways, the report is shown at least half size and scrolls sideways, the activity panel takes the full width on a phone (under 600 px; on a tablet it is a 430 px side panel over the report) (✕ closes it) and the Activities table scrolls sideways.
- **Rulers in the Activities table** too: the row under the pointer (or the one you are typing in, marked with an amber edge) and the column under the pointer are highlighted.
- **Activities tab columns** can be dragged the same way (double-click the edge: autofit; *Reset widths*); the widths are saved with the project.
- **The SAR logo** heads every location page (and the cover, and each page of the exported Report).
- **Culvert type** (Site layout tab → Type): **Cells** (box) or **Pipes** (round). It changes the schematic card, the “N PIPES” caption, the report headers and the exported scope line
  (`2 pipes │ …`, which re-imports as pipes). Claude's fill can propose it too.
- **Actuals in the Activities tab**: Actual start / Actual finish (date-time) and % done are editable in the table (an actual finish makes it 100 %), next to the plan and the Remarks.
- **Locations** (top of the Activities tab): rename a location and its scope line, **+ New location** (one starter activity), duplicate (without actuals), move earlier/later,
  delete. The workbook's location list holds up to 10. Renaming keeps the other site-layout facts (only code and chainage follow the name). Undo covers all of it.
- Reordering / deleting renumbers the activities (1..n) and keeps every link that is still valid. An activity whose predecessor was removed or now comes
  later is unlinked and **keeps its planned start**, so no date moves silently (a note says which).
- **Undo / Redo** (header buttons, Ctrl+Z / Ctrl+Shift+Z): every edit — a drag is one step, adding/deleting/reordering/renaming each their own.
- The activity panel no longer covers the Gantt: while it is open the report shrinks (zoom) to the space left of it.
- **The mobile report file also updates the site**: it carries the project, so "Import contractor update" (review first) or "Open update / project" (replace) accept it like a contractor file.
- **Buffer to hand-back** is no longer a column of the location table: the grey strip above it shows `BUFFER TO HAND-BACK -1.0 h` with a verdict badge (LATE when negative, AHEAD when positive, ON TIME at about zero). Saved column widths from before are migrated; the Excel Report keeps its own Buffer column.
- **Dates in the report table are changed only from the Dates ▸ side window** (clicking a date cell just selects the row). Planned dates keep the links (the lag / duration follow); the Actual / Forecast columns show the actual start / finish when there is one (bold) or the forecast (grey). Click the Act. % cell and type to set the progress (an actual finish keeps it at 100 %).
- **Everything on both outputs**: the contractor's offline copy is the same app (all features, minus Excel); the mobile viewer shows every display feature (grouped Start / Finish columns, the buffer badge, resized columns / rows, the summary table) and has a **Start/Finish** button to switch the date columns for the session.
- **Dates side window**: select an activity and press the light-blue **Dates ▸ #n** button in the top bar: a window opens at the side (full width on a phone) with the calendars (date + time) of the planned start / finish, the actual start / finish and the % complete, applied as you pick; ✕ / Esc close it. It follows the selected activity and works in the contractor copy too.
- **Dur BL total** (the TOTAL row of a location) is the elapsed baseline time, from the first planned start to the last planned finish, so overlapping activities are not added twice (the plain sum of the durations still weights the percentages). The Dur Actual total works the same way (first actual start to last actual finish of the finished activities). The Excel export keeps the plain sums.
- **Print in the mobile report**: the 🖨 Print button of the viewer prints (or saves as PDF) every page of the report, not only the one on the screen; the site's own *Print / PDF* button does the same for the app.
- **Several relationships per activity**: an activity starts when the LAST of its relationships allows it. Drag from a dot of one bar to another bar to add one (a further link is added; the same predecessor and type is replaced), or use *Add another predecessor* in the activity panel (it lists them with their type / lag and a Delete button). **To delete one on the Gantt: click its arrow (it turns red) and press Delete** (Esc un-picks). The first relationship is the one the Activities tab and the Excel export show; the others live in the project file, the contractor copy and the mobile report (all arrows are drawn).
- **Activities tab side window**: click a row and the top-bar **Activity ▸ #n** / **Dates ▸ #n** buttons work there too (the same side windows as on the Report); the table shrinks to leave room. An activity with several relationships shows a yellow **+n more** badge under *Follows*: click it to open the side window with all of them (edit type / lag, delete, add another).
- **Links ▸ side window** (green button in the top bar, Report and Activities tabs): select an activity and it opens a window with ALL its relationships: what it follows (several allowed: change the predecessor / type / lag, delete, add another) and what follows it (successors: change type / lag, open, delete, and *Add a successor*). Only one side window (Activity / Dates / Links) is open at a time. Works in the contractor copy too.
- **Predecessors / Successors columns** (report table, before Remarks; hidden by default: tick **Pred / Succ columns** in the settings bar to show them): each activity shows the activities it follows and the ones that follow it as `number + type + lag`, e.g. `3FS+2h, 5SS` (all the relationships, several allowed). Change them with the Links ▸ window. They resize like the other columns, appear in the mobile report and the contractor copy; the Excel workbook does not have them. Saved column widths from before are migrated.
- **Printing**: A4 landscape with a 5 mm margin on every side and every page scaled to fit inside it, so a printer's unprintable edge never clips the right / bottom of a page (Chrome's preview shows the printable area).
- **Shutdown details** (SAR protocol NSR-SWP-01-PM-MD): per activity *Crew / team*, *Equipment*, *Manpower*, *Hold point* (inspection), *SAR attends* and *Delay cause*, in the Activities tab (extra columns at the end) and in the Activity side window (*Shutdown details*). A hold point shows as a ◆ before the activity name on the report (red when SAR attends).
- **SAR status levels** (protocol §6-§7; before the possession starts, i.e. the report time is not past the possession start, a plan that fits the window is **Green** even when its buffer is tight; a plan that overruns the window is Red): every location and the project get a level: **Green** on plan, **Yellow** early warning (buffer under 2 h or an activity already slipping), **Orange** actual delay (forecast later than planned), **Red** handback at risk (buffer negative). Shown as the *SAR level* column of the cover's summary table, a SAR LEVEL chip on each location page and the *SAR status level* row of the cover. The *Status update* row tracks the minimum update frequency (2 h / 1 h / 1 h / 30 min): *Log update now* records the update time and the next one is counted down (OVERDUE in red). *Shutdown ref* and *Contractor responsible manager* are in the settings bar.
- **SAR document header / footer**: every report page (cover and locations) carries the SAR document control block of the protocol (Function / Department / Document Title with the logo on top; Document No. / Rev. No. / Effective Date / Page at the bottom). The values are the protocol's own (NSR-SWP-01-PM-MD, Rev 01, 20 September 2026) and can be changed in *Protocol forms → Document control*.
- **Protocol forms tab** (also in the contractor copy): *D · Shutdown Status Update*, *B · Delay Notification*, *C · Recovery Plan* and *A · RACI* as A4 portrait pages with the SAR header / footer, filled in from the tracker (progress, variance, delay, forecast, hand-back, outstanding activities, SAR level, next update); the contractor types the recovery action, resources, SAR support, impact etc. and the delay *Cause* (a list). *Print / PDF* prints the form shown.
- **SAR shutdown tracker workbook** (.xlsx, formulas, English): *SAR plan template (blank)* in the top bar downloads the workbook a contractor fills to submit a shutdown plan, and *plan as SAR template* writes the current project into it. First sheet *Dashboard* (one A4 page: the whole project's SAR level, planned / actual progress, forecast finish, hand-back and buffer; then one row per culvert with its chainage, cells, length, plan start / finish, forecast finish, buffer, planned and actual progress as bars, SAR level and its site layout card — all formulas from the Plan sheet). Input sheets: *Project* (possession window, shutdown ref, manager, document control), *Locations* (one row per culvert), *Plan* (one row per activity: crew, equipment, manpower, predecessors, start / finish, hold point, SAR attends, delay cause, actuals, remarks), *Lists*. Live sheets (no typing): *Gantt* (a Plan bar and an Actual / Forecast bar per activity, hour columns, cut-off column, status, variance, SAR level and buffer, cut-off = the Project sheet or NOW()), *Status Update* (Appendix D), *Delay Notification* (Appendix B: pick the activity Ref) and *Recovery Plan* (Appendix C: pick the culvert): they fill themselves from the plan and the contractor types the yellow cells. The forecast follows the site's rules (a slip is carried through the links, a planned gap absorbs it); checked against the site on 115 activities with no difference. Every sheet prints on A4 (the Gantt prints one culvert per page, each page with the SAR header and a two-line culvert header: the title bar with the culvert's name, SAR level, buffer, planned / actual, forecast finish, hand-back and activities behind plan, and a strip with the plan finish, hold points and manpower; the activities follow directly — the site layout cards are on the Dashboard — the page breaks are set when the workbook is written, so write it again with *plan as SAR template* after adding culverts; Gantt and Plan landscape, fit to one page wide with the header rows repeated and the print area ending at the last activity; forms portrait, one page each). Load a filled workbook with *new from Excel tracker / SAR plan template*: dates are authoritative and the predecessors (`REF`, or `REF` + type + lag such as `C290-05SS+1`, several separated by commas) give the logic.
  Sheet order: Dashboard, Gantt, Status Update, Delay Notification, Recovery Plan (teal tabs, in printing order), then Project, Locations, Plan, Lists (grey). The Dashboard prints on two pages: the site plan (Hofuf / Riyadh, Main Lines 1 and 3, Stations 33 and 35 with their turnouts, the culverts side by side; drawn when the project's `shutdown.trackPlan` is set) with the project figures, then the culvert table (planned / actual %, var, SAR level, lines, site layout card). Chainages are written as `TK` (track kilometre) in the workbook. The Gantt page shows Ref, Activity, Line, Dur, %, Status and Var only (Culvert, Crew, Hold point, Start and Finish are hidden columns, still in the Plan sheet).
  Updates are typed on the Gantt sheet, in yellow cells right of the chart that are not printed: the update time (empty = now) in row 4 and, per activity, Actual start, Actual finish, % complete, Delay cause and Remarks. The Plan sheet's actual columns still work when those cells are empty; the importer reads the Gantt cells first.
- **Start + finish columns** (checkbox in the settings bar): Planned and Forecast become two columns each under a grouped header (Planned: Start | Finish, Forecast: Start | Finish); the page grows wider. The forecast start is the actual start when there is one, otherwise the forecast finish minus the duration. Typing in the Planned Finish cell still sets the finish; a column's width handle sets both sub-columns. Not in the Excel export.
- **Summary table on the cover** (Report tab and the mobile viewer): click a cell and thick lines on its edges resize the column (left / right) or the row (top / bottom, double-click the bottom one for automatic); sizes are saved with the project, widen the cover page when needed, and the two *Reset* buttons put them back. Rulers highlight the row and column under the pointer (a tap in the viewer). (Not exported to Excel; the table is computed, so no typing in it.)
Fine adjustments (exact lag/duration) are in the activity panel (click the activity).

## How the forecast works
Each activity has one predecessor (`PRED`), a relationship (`FS`/`SS`/`FF`/`SF`) and a lag. A delay (or gain) is carried
**along that link**, less any planned slack between the two joined ends, so it reaches only what depends on it; parallel
branches are not delayed by each other. A location's forecast finish is its **latest** forecast activity (not necessarily
the last row), and the buffer to hand-back is measured from that. The Excel export uses the same rule in live formulas.

## Opening a raw CRP2 progress sheet
The sheet has start/finish times but no predecessors. The app keeps the dates the sheet shows (repairing a typed time that lost
its +24 h, and reporting every repair) and rebuilds each activity's predecessor link from the sheet's own formulas, falling back to
the times. The **Relationships** tab lists every link. To review or change the logic, send the sheet to Claude in the chat session:
changes are validated so that every link still reproduces the sheet's planned start to the minute (`src/links/diff.ts`), then a
corrected tracker workbook is exported.

## Develop

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit + round-trip + Excel checks
npm run typecheck && npm run build
```

`npm test` includes cross-checks that recalculate the exported workbook with LibreOffice and compare every
activity with the engine; they skip themselves if `soffice` is not installed. To regenerate their expected
files: `node tests/tools/make-golden.mjs` (needs LibreOffice).

## Deploy

### 1. GitHub Pages (the app)
1. Repo **Settings → Pages → Source: GitHub Actions**.
2. Push to `main`; `.github/workflows/pages.yml` type-checks, tests, builds and publishes `dist/`.

### 2. The Claude proxy (Cloudflare Worker) — only needed for *Ask Claude*
```bash
cd worker
# put your Pages origin in wrangler.toml → ALLOWED_ORIGINS  (e.g. https://YOUR-USER.github.io)
npx wrangler secret put ANTHROPIC_API_KEY     # paste the key; it is stored only in Cloudflare
npx wrangler deploy                           # prints https://sar-tracker-claude-proxy.<you>.workers.dev
```
Then set the repository **variable** `CLAUDE_PROXY_URL` (Settings → Secrets and variables → Actions →
Variables) to that URL and re-run the workflow, so the build bakes it in as `VITE_CLAUDE_PROXY_URL`.

The Worker forwards only the app's own request (fixed model, the single `fill_site_layouts` tool, capped size)
and only for the origins in `ALLOWED_ORIGINS`. Origin checking stops other websites from using it, but a
script can fake an `Origin`, so also add a Cloudflare rate-limit rule on the Worker route if the URL is public.

**Without a proxy** the Site layout tab shows a field for your own API key. It is kept in `sessionStorage`
only (gone when the tab closes) and the request goes straight from your browser to Anthropic. Never commit a
key: `.env` is git-ignored, `.env.example` shows the one variable.

## Known limitations
- Reference drawings on the source workbook's *Site Layouts* sheet are not carried over (the import ignores
  everything but `Data Input`); the exported sheet has the layout table and the schematic cards.
- Verified against LibreOffice's calculation, not opened in desktop Excel.
- The brief does not define the cover's ALL LOCATIONS row; it is worst case (max variance and finish, min
  buffer, hours-weighted progress).
