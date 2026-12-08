# P6 Web — Schedule Studio · استوديو الجدولة

A free, static web app (no build, no server, no data upload) that **opens, edits, schedules and exports Primavera P6 files** in the browser — and can be published on GitHub Pages.
تطبيق ويب ثابت ومجاني (بدون سيرفر وبدون رفع بيانات) **لفتح وتعديل وجدولة وتصدير ملفات Primavera P6** مباشرة من المتصفح، ويُنشر على GitHub Pages.

## الشكل / Look & feel

واجهة على طراز Primavera P6 Professional: شريط عنوان، قوائم File/Edit/View/Enterprise/Project/Tools/Admin/Help، تولبار، شريطا أدوات جانبيان، نافذة Activities مع **Layout / Filter**، صفوف WBS ملوّنة حسب المستوى مع شرائط جانبية، أشرطة Gantt بتسميات P6، ولوحة سفلية **Activity Details** أو **Resource Usage Profile** (جدول الموارد + Histogram). **كليك يمين** على الأنشطة والـ Gantt وعناوين الأعمدة وجدول الموارد (قص/نسخ/لصق، Assign Predecessors/Successors/Resources/Calendar/Constraint، Progress، Select، Indent…).

![screenshot](docs/screenshot.png)

## نوافذ P6 وقوائمها الكاملة / Windows & full menus

* **نوافذ** بتبويبات علوية مثل P6: Projects, Resources, Activities, Resource Assignments, WBS, Expenses, WPs & Docs, Thresholds, Issues, Risks (من قائمة Project / View ← Show on Top أو الشريط الأيسر).
* **Resources**: ID / الاسم / النوع / وحدة القياس / الدور / Default Units + تبويبات General / Details / **Units & Prices** (أسعار بتاريخ سريان) / Roles / Notes / UDF. **Resource Assignments**: مجمّعة حسب Cost Account مع جدول زمني للوحدات والتكلفة.
* **Edit**: Cut/Copy/Paste, Add, Delete, **Dissolve**, **Renumber Activity IDs**, Assign ▸, Link/Unlink, **Fill Down** (Ctrl+E), Select All, **Find / Find Next / Replace** (Ctrl+F / F3 / Ctrl+R), Spell Check (F7), User Preferences.
* **v2.10.1**: ملف المشاركة بيثبّت كمان **لغة الواجهة والثيم** بتوع المرسل (عربي/إنجليزي، P6/فاتح/داكن) — المستلم يقدر يغيّرهم بعد كده من الزراير.
* **v2.10.0 – حفظ كملف HTML للمشاركة**: File ← «حفظ كملف HTML للمشاركة (مشروع + تمبلت)…». بيطلّع ملف HTML واحد فيه البرنامج + المشروع المفتوح + التمبلت الحالي (الأعمدة، التجميع، الترتيب، الفلتر، البارات، المقياس الزمني، النوافذ، التمبلتات المحفوظة). أي حد يفتحه في المتصفح من غير إنترنت أو تثبيت يلاقي نفس المشروع بنفس الشكل، وبيتحفظ عنده كمشروع منفصل. (النسخة الأوفلاين بتحمل نسخة مضغوطة من نفسها لتوليد الملف.)
* **v2.9.2**: استيراد XER للجداول المحمّلة بالتكلفة — التكلفة على مستوى الـ assignment (target_cost / act_cost / remain_cost) بقت بتتقرأ حتى لو سعر الوحدة في جدول الموارد صفر، فبقت الميزانية (BAC) والتكلفة الفعلية والـ Earned Value و Performance % Complete للـ WBS تطابق البريمافيرا.
* **v2.9.1**: إصلاح محاذاة عناوين الشهور فوق التوزيع في Resource Assignments (كان كلاس CSS متعارض بيوسّع عمود شهر الـ Data Date)، وإضافة **مسطرة للسطور**: خط إرشاد بيتحرك مع الماوس عبر الجدول والتوزيع الزمني (Resource Assignments / WBS / Usage Spreadsheet) مع خطوط شبكة.
* **Activity Usage Spreadsheet (v2.9.0)** على طريقة P6: من View ← Show on Bottom ← Activity Usage Spreadsheet. بيعرض نفس صفوف جدول الأنشطة (WBS والأنشطة والمجموعات) موزّعة زمنياً، وكل WBS = مجموع أنشطته. زرار **Fields…** يفتح نافذة P6: Available Options (Cumulative / Time Interval ← Costs / Earned Value / Units) إلى Selected Options مرتبة، وكل حقل بيظهر في سطر مستقل مع عمود Spreadsheet Field. المقياس الزمني يوم/أسبوع/شهر/ربع/سنة. التكلفة = موارد + مصروفات الأنشطة. (حقول Financial Period غير متاحة لأن المشروع ما فيهوش فترات مالية.)
* **WBS (v2.8.0)** على شكل P6: شجرة بطي/فتح، أعمدة قابلة للاختيار والترتيب (Columns…)، بارات ملخّصة على Timescale (يوم/أسبوع/شهر/ربع/سنة) مع الخط المرجعي، وتحكم كامل: إضافة، حذف (مع الأنشطة أو نقلها للأب)، **نسخ/قص/لصق** (مع الأنشطة أو الهيكل فقط)، تكرار، **سحب وإفلات**، تحريك لأعلى/لأسفل، Indent/Outdent، إعادة ترقيم الأكواد، تعديل مباشر للكود والاسم، وتبويبات General / Notebook / Budget Log / Budget Summary / WBS Milestones / Earned Value. اختصارات: Ins, Del, F2, Ctrl+C/X/V/D, Ctrl+↑↓←→.
* **Project**: Activities, Additional Activities View, Resource Assignments, WBS, **Assign / Maintain Baselines** (عدة بيزلاين ورئيسي)، Expenses, WPs & Docs, Thresholds (مراقبة تنشئ Issues)، Issues, Risks, Set Default Project.
* **View**: Layout ▸ (Open / Save / Save As)، Show on Top/Bottom، Bottom Layout Options، Bars، Columns، Time Scale، Filter By، Group and Sort، Progress Spotlight، **Progress Line**، Attachments، Line Numbers، Critical Path (driving)، **Check Schedule**، Table Font and Row، **Trace Logic** (Activity Network)، Hint Help، Status Bar، Zoom، Expand/Collapse/Collapse To، Toolbars.
* لا يوجد: Launch (تطبيقات P6 الأخرى)، Lock Toolbars، قاعدة بيانات مشتركة/Access Mode (التطبيق محلي بالكامل). بيزلاين متعدد، Issues، Thresholds، Risks، Docs وDiscussion تُحفظ في المتصفح/JSON فقط وليس في XER.

## Schedule / Filters / Group and Sort / قوائم Tools-Enterprise-Admin
- **Schedule (F9)**: نافذة P6 (Data Date، Forecast start، Log to file/HTML، Overwrite/Append، View Log، **Options**: Retained Logic / Progress Override، Critical = Total Float أو Longest Path، Lag calendar، Total Float from).
- **Filters**: Default / Global / User Defined، اختيار أكثر من فلتر مع All / Any، New/Modify لبناء فلتر بشروط، Make Global.
- **Group and Sort**: حتى 8 مستويات (WBS بمستوياته، Status، Float، Activity Codes…)، ألوان وإزاحة وإجماليات، وSort متعدد. عمود Page Break موجود (يظهر كخط فاصل في المعاينة وينفّذ فاصل صفحة عند الطباعة من المتصفح).
- أزرار شريط الأدوات بأسهم منسدلة (Bars, Columns▾, Timescale, Filter▾, Group&Sort▾, #▾) وقوائم Layout وزر الفأرة الأيمن على الـ Gantt.
- قوائم Tools / Enterprise / Admin بنفس ترتيب P6. الميزات الفعلية: Schedule, Check Schedule, Apply Actuals, Update Progress, Recalculate Costs, Global Change, Thresholds, Issues, Reports, Calendars, Codes, UDF, Roles, Cost Accounts. أما Level Resources وSummarize وVisualizer وPublish وEPS/OBS وغيرها فمعروضة في القائمة لكنها تظهر رسالة أنها غير متاحة في النسخة الثابتة.

## الاختصارات / Keyboard shortcuts
Ctrl+A يحدد كل الصفوف، وCtrl+C ينسخ الصفوف المحددة (بالعناوين) كنص بفواصل Tab يُلصق مباشرة في Excel، وCtrl+Shift+C ينسخ الجدول كله. إضافة لاختصارات P6: F9، Ctrl+Num ±، Home/End، PageUp/Down، وغيرها — القائمة الكاملة في Help ▸ Keyboard Shortcuts.

## تصدير Excel (.xlsx)
زر Excel في شريط الأدوات (أو Edit ← Export Selection/All to Excel، أو كليك يمين): ينشئ ملف .xlsx حقيقي بتجميع Excel (Outline) حسب مستويات الـ WBS، وألوان الـ WBS، وإزاحة، وتواريخ وأرقام فعلية، وصف عناوين مثبت وفلتر. المحدد أكثر من صف يُصدَّر، وإلا يُصدَّر الكل.

## قاعدة بيانات المشاريع (Projects / EPS)
نافذة Projects بشكل P6: شجرة EPS ومشاريع تحتها (Project ID، Status، المدير، الأنشطة، البداية/النهاية، Data Date، آخر حفظ). New EPS / New Project / Open / Properties / Copy / Export XER / Delete، ونسخ احتياطي واستعادة لكل القاعدة في ملف JSON. التخزين داخل متصفحك (IndexedDB) — لا يوجد سيرفر ولا مشاركة بين الأجهزة؛ استخدم Backup لنقلها.

## تسجيل الدخول وإعدادات قاعدة البيانات
شاشة دخول بشكل P6 (Login Name / Password / Advanced لاختيار القاعدة / Connect / Disconnect / Edit database configuration) ونافذة Database Configuration لإضافة قواعد بيانات محلية متعددة (كل Alias هو IndexedDB مستقل في المتصفح)، مع Test ونسخ وحذف والتبديل بينها. كلمة المرور اختيارية (Admin ← Change Password) وهي قفل محلي للراحة وليست حماية حقيقية. يمكن إيقاف الشاشة من Preferences.

## Project Controls Dashboard (English, SAR-style)
View ▸ Dashboard (or the teal chart icon in the toolbar). KPIs, S-Curve, SPI curve, progress by WBS, critical-path Gantt, float distribution, manpower histogram, look-ahead (2–12 weeks), achieved-in-period, out-of-sequence analysis with auto-fix (FS→SS / remove logic, impact preview, undo), areas of concern (duration overruns, late starts, negative float, constraints, open ends…) and a risk register with heat map (project risks + schedule-detected risks). Filters: WBS, status, type, max float, resource, activity code, progress basis, granularity, period, look-ahead, search. Every KPI, chart element and table row opens a detailed drill-down. Print / PDF button included. A **DCMA 14-point assessment** (logic, leads, lags, relationship types, hard constraints, high float, negative float, high duration, invalid dates, resources, missed tasks, critical-path test, CPLI, BEI) gives a pass/fail health score with drill-down, and **Export to Excel** writes the whole dashboard (KPIs, DCMA, failing activities, critical, negative float, OOS, areas of concern, risks) as a formatted multi-sheet workbook.

## Planner tools (Tools menu)
- **Schedule Comparison** – compare the open schedule with an XER/PMXML file, a project from the database or the baseline (matched by Activity ID): added/deleted activities, start/finish/duration/%/float/status/constraint changes, logic added/removed, critical-path entrants/leavers, milestone slippage, finish movement; exports a multi-sheet Excel.
- **Export Progress Template (Excel)** / **Import Progress from Excel** – field-friendly update loop: the template lists open activities with yellow input columns (Actual Start, Actual Finish, % Complete, Remaining Duration); the import (.xlsx or CSV) validates (unknown ID, finish before start, % outside 0–100, actuals after the data date) and shows a preview before applying through undoable edits.
- **What-If Scenarios** (Tools ▸ What-If Scenarios) – named scenarios saved with the project. Changes: activity duration (±days / % / set), delay event (TIA-style fragnet inserted before an activity), lag change, add/remove relationship, constraint, scale all open durations (optionally per WBS). Each run re-schedules a copy and compares it with the current schedule (finish movement, critical entrants/leavers, changed activities); compare all scenarios side by side, export to Excel, or apply one to the live schedule (undoable).
- **Level Resources** (Tools ▸ Level Resources, Shift+F9) – set a daily limit (hours/day) per labour resource; not-started activities are placed serially (early start, least float first) at the earliest start where the resources fit. Preview on a copy with finish movement, before/after histogram per resource, delayed-activities list; optional "within float only" (keeps the finish date); Apply is undoable and **Clear leveling** restores the original constraints. Started / completed / hard-constrained activities and milestones are never moved; an activity that alone exceeds the limit can only be separated from others (reported).
- **Driving Path** (Tools ▸ Driving Path) – traces back from a target activity (default: the selected one, else the last finish) through relationships with zero relationship float, optionally including near-driving paths within N days; select the path in the table, or export to Excel.
- **Delay & Recovery** (View ▸ Delay & Recovery, or the Tools menu entries) – one window with six tabs, saved with the project:
  - **EOT Register** – delay events with cause, classification (excusable-compensable / excusable-non-compensable / non-excusable), party, contract clause, notice chain (awareness → notice → particulars, checked against the 28 / 84-day limits, optional "late notice bars the claim"), claimed / approved days, status and a **fragnet** (What-If operations).
  - **Delay Analysis (TIA)** – independent and cumulative (chronological) time-impact analysis on the current schedule, critical-path test, float absorbed, concurrency with non-excusable delay (time without money), EOT entitlement in working days, revised completion date, EOT build-up chart, windows analysis between saved revisions; store assessed days in the register or turn the excusable events into a What-If scenario.
  - **Delay Report** – printable / downloadable (HTML → PDF) report in English or Arabic: executive summary, method, update register, event register, TIA per event, cumulative EOT, windows, concurrency, per-event narrative, fragnet appendix, reservations; plus Excel.
  - **Fix Out-of-Sequence** – detection per relationship type (FS/SS/FF/SF, lag), severity, what Retained Logic / Progress Override would do to the finish, a per-row fix (keep, FS→SS, SS+FF pair, delete – nothing is deleted automatically), impact preview, loop / duplicate guards and an exportable audit log.
  - **Recovery Schedule** – target finish (default: contract + approved EOT); levers (remove lags, fast-track FS→SS with an FF tail, compress durations with a cost premium) are tested on copies and chosen greedily by real days gained per risk / cost; required vs achievable days, action register (owner / due), apply, save as scenario, Excel.
  - **Revisions** – Rev 0, 1, 2… register with reason, linked EOT events, approval status log, pre-submission checks (open ends, negative float, constraints, lags, OOS, actuals frozen vs previous revision, finish vs contract + approved EOT), optional baseline snapshot (contract baseline kept), comparison with the previous revision / current schedule, Excel.
- **Arrange menus & toolbars** (View ▸ Arrange Menus & Toolbars, or right-click any bar) – like P6's movable toolbars: every menu, every toolbar button / divider / box and every side-bar button can be dragged to a new place; click an item to move it one step with ◀ ▶, hide it with ✕ or bring it back with ＋; click an item and press ↵ to start a **new toolbar row** from it (stack the toolbar in as many rows as you like, like P6; "Two-row toolbar" is a one-click preset); the toolbar can dock at the top or the bottom. The layout is saved in your settings and survives rebuilds / reloads; "Reset layout" restores the default.
- **Resource Assignments window (P6 style)** – grid of activity × resource assignments with a multi-level **Group and Sort** (default Resource ▸ WBS; any levels from Resource, WBS levels, Cost Account, Role, Resource Type, Status, Calendar, Start/Finish with Month/Quarter/Year intervals, activity codes, UDFs; Indent, To Level, colours, Show totals / grand total / summaries only, Show Title / ID / Name), the same **Columns** dialog as P6 (Available options by category / Selected options, up / down, Default) with ≈ 45 fields (units, costs, dates, durations, % complete, earned value, codes), and a **time-phased spreadsheet** on the right with a changeable **Timescale** (Day / Week / Month / Quarter / Year, custom range and width) and **Display** measure (budgeted / actual / remaining early / remaining late / at-completion units and costs, planned and earned value, cumulative). Bands collapse / expand, columns resize, the splitter moves; both panes are virtualized (4,000 assignments render in ~40 ms). View ▸ Group and Sort / Columns / Timescale act on this window while it is active.
- **S-Curve preview → Excel** – the same command first opens a live preview window: options on the side (basis, timescale, range, WBS scope / level, per-period or cumulative, measures, distribution views, resources), KPI strip, S-Curve chart and a table for every sheet that will be exported; every change refreshes instantly and **Export to Excel** writes exactly what you see. (Tools ▸ Export S-Curve to Excel, or the button in the Resource Assignments window) – SAR-styled workbook (logo, SAR blue headers, tab colours) with a Summary (BAC, PV, EV, AC, SPI, CPI), an **S-Curve** sheet (planned / actual / forecast per period, cumulative and %, with a native Excel line chart) and distribution sheets **by WBS**, **by resource** and **Resource ▸ WBS** for the planned / actual / forecast measures you tick. Choose cost or units, the timescale (day / week / month / quarter / year, any date range), the resources (all, none, by type or one by one), the WBS scope and level, and per-period or cumulative values.
- Save indicator in the status bar (Unsaved / Saving / Saved HH:MM · database / Saved locally / Failed / Conflict, click to save now) and a browser warning if you close the tab with unsaved changes.

## قاعدة بيانات مشتركة على Google Drive
من Admin ← Database Configuration ← Add ← Driver Type = **Google Drive – shared online database**: اضغط Get setup script، الصق السكربت في script.google.com وانشره Web app (Execute as: Me / Access: Anyone)، ثم ضع رابط /exec في الخانة. تُحفظ المشاريع كملفات في مجلد P6WebDB على درايفك، ويمكنك نسخ **رابط المشاركة** (Admin ← Share Database Link) ليفتحه الفريق فتُضاف القاعدة تلقائياً ويعمل الجميع على نفس المشاريع. يوجد كشف تعارض عند الحفظ، ونسخة محلية للعمل بدون إنترنت تُزامَن لاحقاً. Oracle وSQL Server وCloud Connect وSQLite ظاهرة في قائمة المشغّلات لكنها غير متاحة من المتصفح.

## ربط مجلد Google Drive مباشرة (Driver: Google Drive folder)
الصق رابط مجلد درايف + OAuth Client ID (يُنشأ مرة واحدة في Google Cloud Console — الخطوات في «Setup guide»)، وسجّل الدخول بحساب جوجل. تُحفظ المشاريع كملفات داخل المجلد، والوصول تحدده مشاركة Drive (شارك المجلد مع فريقك كـ Editor). لا يمكن لصفحة ويب القراءة/الكتابة بالرابط وحده بدون تسجيل دخول جوجل.

## الأيقونات والقوائم والتفاصيل / Icons, File menu, Activity Details

* أيقونات **ملوّنة** بطراز P6 في التولبار والشريطين الجانبيين والقوائم (مجموعة SVG مرسومة داخل `js/icons.js`).
* قائمة **File** كاملة: New / Open / Close All / Page Setup / Print Setup / Print Preview / Print / Import ▸ / Export ▸ / Send Project / Select Project Portfolio / Commit Changes (F10) / Refresh Data (F5) / Recent Projects ▸ / Exit. الطباعة بمعاينة حقيقية للجدول + Gantt.
* **Activity Details** بـ16 تبويباً: General, Status, Resources, Predecessors, Successors, Codes, Notebook, Steps, Feedback, WPs & Docs, Expenses, Summary, Relationships, Risks, User Defined Fields, Discussion — مع نافذة **Customize** (Available Tabs / Display Tabs) بالنقر يمين على شريط التبويبات.
* شريط الحالة: Portfolio / Access Mode / Data Date / Baseline / User / DB.
* الدفتر (Notebook) والمصروفات (Expenses) تُصدَّر إلى XER؛ أما WPs & Docs وRisks وDiscussion فتُحفظ في المتصفح وملف JSON الاحتياطي فقط.

## نافذة Columns وكل أعمدة P6 / Columns dialog

نافذة **Columns** بنفس تصميم P6 (Available Options شجرة بفئات + Selected Options + ▶ ⏩ ◀ ⏪ + ▲▼ + OK / Cancel / Apply / Copy From / Default / Edit Column / Help) مع **أكثر من 120 عموداً** حقيقياً: Activity Codes (Global/Project)، Activity Steps، Costs، Dates، Durations، Earned Value (PV / EV / AC / SV / CV / SPI / CPI / EAC / ETC / VAC / TCPI)، Feedback، General، Lists، Multiple Float Paths، Number of Activities، Percent Completes (Duration / Physical / Units / Cost / Schedule / Performance)، Project Codes، Units، User Defined.
التكاليف تُحسب من **سعر الوحدة** للموارد × الوحدات المعيّنة، والـ PV من بيانات البيزلاين. من قائمة **Admin** تعرّف أكواد الأنشطة والمشروع وحقول المستخدم، وتُعيَّن من تبويبات **Codes / Steps / Feedback / User Defined** في التفاصيل. كل ذلك يُقرأ ويُكتب في ملف XER (ACTVTYPE / ACTVCODE / TASKACTV / PCATTYPE / UDFTYPE / UDFVALUE / TASKPROC / RSRCRATE / PROJCOST…).

## ما الذي يقدّمه / Features

| | |
|---|---|
| **استيراد / Import** | XER (كل المشاريع داخل الملف مع اختيار المشروع)، PMXML، JSON، CSV / لصق من Excel |
| **Gantt** | أشرطة مثل P6: المسار الحرج (أحمر)، البيزلاين تحت كل شريط، التقدّم، Milestones، خطوط العلاقات FS/SS/FF/SF، Data Date، اليوم، Float، تكبير/تصغير بالعجلة (Ctrl) |
| **جدول الأنشطة** | تجميع حسب WBS (طي/فتح)، تعديل أي خلية بالنقر المزدوج / F2 / الكتابة، أعمدة قابلة للإظهار والترتيب والتحجيم، فرز، بحث وفلاتر (حرجة، قيد التنفيذ، متأخرة عن البيزلاين، فلوت سالب) |
| **CPM** | محرك جدولة: تقاويم (أيام العمل + الإجازات)، Lag سالب/موجب، قيود (Start/Finish On or After/Before، Mandatory، ALAP)، Total/Free Float، كشف الحلقات المنطقية، Retained Logic / Progress Override |
| **البيزلاين والتحديث** | حفظ الجدول كبيزلاين، استيراد بيزلاين من XER قديم، **تحديث التقدّم** (Data Date + بداية/نهاية فعلية + %) مع "تقدّم تلقائي حسب الخطة"، استيراد XER محدَّث مع الاحتفاظ بالبيزلاين، أعمدة الانحراف، منحنى S |
| **تحرير بالسحب** | اسحب الشريط لتحريكه، حافته لتغيير المدة، النقطة الصغيرة في نهايته إلى شريط آخر لعمل علاقة؛ اسحب الصفوف لنقلها بين WBS |
| **أخرى** | تراجع/إعادة (60 خطوة)، حفظ تلقائي في المتصفح (IndexedDB) لعدة مشاريع، تقاويم، WBS، موارد وتعيينات، ثيم فاتح/داكن، عربي/English، طباعة |
| **تصدير / Export** | **XER** (يُفتح في P6)، CSV (Excel)، JSON نسخة احتياطية |

## التشغيل محلياً / Run locally

```bash
cd p6-web && python3 -m http.server 8000     # then open http://localhost:8000
```
(أو افتح `index.html` مباشرة؛ كل شيء يعمل بدون سيرفر.)

## النشر على GitHub Pages / Publish

الموقع منشور تلقائياً من workflow الـ Pages الموجود في المستودع على المسار **`/p6-web/`**
(`https://<user>.github.io/<repo>/p6-web/`) عند الدمج في `main`.
لنشره كموقع مستقل: انسخ مجلد `p6-web` إلى مستودع جديد ← Settings → Pages → Deploy from branch → `/ (root)`.

## سير عمل البيزلاين والتحديث / Baseline & update workflow

1. **ملف ← فتح ملف** واختر ملف XER الأساسي (البيزلاين) ← **المشروع ← البيزلاين ← حفظ الجدول الحالي كبيزلاين**.
2. عند وصول التحديث: **ملف ← استيراد تحديث (XER) مع الاحتفاظ بالبيزلاين** — تظهر أشرطة البيزلاين أسفل أشرطة التحديث وأعمدة الانحراف.
   (أو: أدخل التقدّم يدوياً من **المشروع ← تحديث التقدّم**، ثم **تطبيق وجدولة**.)
3. **التقارير** لمنحنى S وأكبر التأخيرات، ثم **ملف ← تصدير XER**.

## ملاحظات مهمة / Notes & limitations

* الجدولة إعادة تنفيذ لـ CPM **على مستوى اليوم**. عند فتح XER تُعرض التواريخ كما هي في الملف، وعند أول تعديل (أو F9) تُعاد الحساب وتظهر رسالة بعدد الأنشطة التي اختلفت تواريخها عن P6. الحالات المتقدمة (توزيع الموارد Leveling، تقاويم بالساعات، LOE/WBS Summary، علاقات بين مشاريع) قد تختلف قليلاً — راجع المخرجات الحرجة في P6.
* ملف XER المُصدَّر يحافظ على باقي جداول الملف الأصلي (الأكواد، OBS، العملات… إلخ) ويُحدّث جداول المشروع/WBS/الأنشطة/العلاقات/التقاويم/الموارد. جرّب استيراده في P6 مع نسخة تجريبية أولاً.
* لا يوجد في هذه النسخة: تعيين موارد بالتكلفة، Activity Codes، Steps، Notebook Topics، تصدير PMXML.
* ملفات `samples/station-sample.xer` مثال جاهز للتجربة.

## الاختبارات / Tests

```bash
node p6-web/tests/engine.test.js
```

## Offline version
`node tools/build-offline.js` writes one self-contained file, `offline/P6-Web-v<VERSION>-offline.html` (CSS + scripts inlined, no network needed; works from `file://`, data stays in the browser's IndexedDB). The version number lives in `js/version.js` (bump it for each release) and is shown everywhere: browser title, status bar badge, Help ▸ About, and the offline file name. The Pages workflow rebuilds the offline file on every deploy (Help ▸ Download Offline Version).
