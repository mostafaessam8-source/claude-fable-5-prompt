# XAU Dynamic Breakout & Profit Grid EA (MT4)

إكسبيرت سكالبينج للدهب: أوامر باي استوب / سيل استوب بتطارد السعر، وتعزيز في الاتجاه الرابح بس، مع بريك إيفن وتريلنج لكل صفقة وحماية للحساب. مفيش مارتنجيل ولا تبريد خسارة.

> **حالة الكود:** اتكتب من غير MetaEditor، يعني ما اتعملوش Compile ولا باك تست. أول خطوة عندك F7، وأي خطأ أو تحذير يظهر ابعته يتصلح.

## الملفات

| الملف | الوصف |
|---|---|
| `XAU_Dynamic_Breakout_Profit_Grid_EA.mq4` | كود الإكسبيرت |
| `XAU_Grid_Conservative.set` | إعدادات متحفظة |
| `XAU_Grid_Balanced.set` | الإعدادات الافتراضية |
| `XAU_Grid_Aggressive.set` | إعدادات هجومية |

## 1. شرح الاستراتيجية

1. **البداية (مفيش صفقات):** باي استوب فوق Ask وسيل استوب تحت Bid بمسافة 0.30$.
2. **المطاردة:** الباي استوب بينزل ورا السعر لو السعر بعد عنه لتحت، ومش بيطلع لما السعر يقرب منه (عشان الكسر ينفذه). السيل استوب بالعكس. التعديل بيحصل كل 0.05$ حركة وبحد أدنى 500 مللي ثانية بين التعديلات.
3. **التعزيز في الربح:** بعد تنفيذ أول باي، الإكسبيرت يحط باي استوب جديد على بُعد `GridStep` من آخر صفقة، بشرط إن السلة رابحة وآخر صفقة مؤمّنة على البريك إيفن. لو الشروط اتكسرت الأمر بيتمسح. لحد 5 صفقات لكل اتجاه.
4. **البريك إيفن:** كل صفقة لوحدها، بعد ربح 0.20$ الستوب يروح لسعر الدخول + 0.05$ (+ العمولة والسواب).
5. **التريلنج:** كل صفقة لوحدها، يبدأ بعد 0.30$ ويمشي 0.15$ ورا السعر. وفيه وضع ATR ووضع تريلنج على ربح السلة كلها.
6. **الاتجاه العكسي** حسب `TradingMode`:
   - `Single`: الأمر العكسي بيتمسح طول ما فيه سلة مفتوحة.
   - `Close and Reverse`: لو الأمر العكسي اتنفذ، السلة القديمة تتقفل.
   - `Hedging` (الافتراضي): السلتين مستقلتين، كل واحدة بتعزيزها وستوباتها.
7. **الحماية ليها الأولوية:** لو أي حد اتكسر (دروداون، خسارة يومية، هدف يومي، خسائر متتالية) الأوامر المعلقة بتتمسح والدخول بيقف.

**الوحدات:** كل المسافات بسعر الدهب المطلق (0.30 = 30 سنت حركة) وبتشتغل زي ما هي على 2 و3 ديجيت. لو اخترت `DistanceMode = Broker Points` لازم تكتب القيم بالنقاط (300 بدل 0.30 على 3 ديجيت). `MaxSpreadPrice` دايماً بالسعر.

## 2. قائمة الإعدادات

**GENERAL**

| Input | Default | Meaning |
|---|---|---|
| `MagicNumber` | `357701` | Magic number |
| `DistanceMode` | `DIST_PRICE` | Unit of ALL distance inputs |
| `TradingMode` | `TM_HEDGE` | Direction / reversal mode |
| `StartTradingOnLoad` | `true` | Start trading when the EA is loaded |
| `Slippage` | `50` | Slippage (broker points) |
| `MaxRetries` | `3` | Retry attempts per trade request |
| `RetryDelayMs` | `300` | Delay between retries (ms) |

**INITIAL PENDING ORDERS**

| Input | Default | Meaning |
|---|---|---|
| `InitialLot` | `0.03` | Lot of the first order |
| `BuyStopDistance` | `0.30` | Buy Stop distance above Ask |
| `SellStopDistance` | `0.30` | Sell Stop distance below Bid |
| `InitialStopLoss` | `0.50` | Stop loss distance |
| `TakeProfit` | `0.00` | Take profit distance (0 = off) |

**DYNAMIC PENDING ORDERS**

| Input | Default | Meaning |
|---|---|---|
| `EnableDynamicPendingOrders` | `true` | Pending orders chase the market |
| `PendingOrderDistance` | `0.30` | Distance kept while chasing |
| `PendingModifyStep` | `0.05` | Minimum move before modifying |
| `MinimumModificationIntervalMs` | `500` | Minimum time between modifications (ms) |

**PROFIT GRID / PYRAMIDING**

| Input | Default | Meaning |
|---|---|---|
| `GridStep` | `0.30` | Distance between grid entries |
| `MaxBuyPositions` | `5` | Max BUY positions |
| `MaxSellPositions` | `5` | Max SELL positions |
| `RequireProfitableBasket` | `true` | Add only when the basket is in profit |
| `RequirePreviousPositionProtected` | `true` | Newest position must be at break-even |
| `RequireAllPreviousPositionsProtected` | `false` | ALL positions must be at break-even |

**LOT MANAGEMENT**

| Input | Default | Meaning |
|---|---|---|
| `LotMode` | `LOT_FIXED` | Lot sizing mode |
| `FixedGridLot` | `0.03` | Fixed mode: lot of grid orders |
| `LotIncrement` | `0.01` | Linear mode: added per grid level |
| `RiskPercent` | `0.50` | Risk mode: % of balance per order |
| `MaximumLot` | `0.10` | Maximum lot per order |

**BREAK-EVEN**

| Input | Default | Meaning |
|---|---|---|
| `EnableBreakEven` | `true` | Enable break-even |
| `BreakEvenTrigger` | `0.20` | Profit distance that triggers it |
| `BreakEvenOffset` | `0.05` | Profit locked beyond the entry |
| `IncludeCommissionAndSwap` | `true` | Add commission and swap to the level |

**TRAILING STOP**

| Input | Default | Meaning |
|---|---|---|
| `EnableTrailingStop` | `true` | Enable trailing stop |
| `TrailingMode` | `TRAIL_FIXED` | Trailing mode |
| `TrailingStart` | `0.30` | Profit distance that starts trailing |
| `TrailingDistance` | `0.15` | Fixed mode: distance behind price |
| `TrailingStep` | `0.05` | Minimum improvement per modification |
| `ATRPeriod` | `14` | ATR mode: period (chart timeframe) |
| `ATRMultiplier` | `1.5` | ATR mode: multiplier |
| `BasketTrailStartMoney` | `3.00` | Basket mode: profit that arms it (money) |
| `BasketLockPercent` | `60.0` | Basket mode: % of peak profit to lock |

**STOCHASTIC FILTER**

| Input | Default | Meaning |
|---|---|---|
| `EnableStochasticFilter` | `false` | Enable the filter |
| `StochasticMode` | `ST_CROSS` | Filter mode |
| `KPeriod` | `5` | %K period |
| `DPeriod` | `3` | %D period |
| `Slowing` | `3` | Slowing |
| `OverboughtLevel` | `80` | Overbought level |
| `OversoldLevel` | `20` | Oversold level |

**RISK MANAGEMENT**

| Input | Default | Meaning |
|---|---|---|
| `MaxSpreadPrice` | `0.20` | Max spread in gold price (0 = off) |
| `MaxTotalPositions` | `10` | Max open positions (both sides) |
| `MaxTotalLots` | `0.30` | Max total open lots |
| `MaxEquityDrawdownPercent` | `15.0` | Hard stop: equity drawdown % (0 = off) |
| `MaxDailyLossPercent` | `0.0` | Hard stop: daily loss % (0 = off) |
| `DailyProfitTargetPercent` | `100.0` | Stop for the day at this profit % (0 = off) |
| `MinimumMarginLevelPercent` | `300` | No entries below this margin level (0 = off) |
| `MaxConsecutiveLosses` | `0` | Stop after this many losses in a row (0 = off) |
| `CooldownAfterLossSeconds` | `0` | Pause after a losing trade (seconds) |
| `ProtectionMode` | `PR_CLOSE_ALL` | Action when a hard limit is hit |
| `ResetLocksOnNewDay` | `true` | Drawdown / loss-streak locks reset next day |

**TRADING SESSIONS**

| Input | Default | Meaning |
|---|---|---|
| `SessionMode` | `SES_ALL` | Trading session |
| `ServerGMTOffset` | `0` | Broker server time minus GMT (hours) |
| `CustomStartHour` | `8` | Custom: start hour (server time) |
| `CustomStartMinute` | `0` | Custom: start minute |
| `CustomEndHour` | `20` | Custom: end hour (server time) |
| `CustomEndMinute` | `0` | Custom: end minute |
| `FridayCloseProtection` | `true` | Stop new entries late on Friday |
| `FridayCloseHour` | `21` | Friday: stop hour (server time) |
| `FridayClosePositions` | `false` | Friday: also close open positions |
| `EnableNewsBlackout` | `false` | Pause around the times below |
| `NewsTimes` | `""` | Daily server times "HH:MM,HH:MM" |
| `NewsMinutesBefore` | `15` | Minutes before each time |
| `NewsMinutesAfter` | `15` | Minutes after each time |

**DASHBOARD**

| Input | Default | Meaning |
|---|---|---|
| `ShowDashboard` | `true` | Show the dashboard |
| `PanelX` | `10` | Panel X |
| `PanelY` | `22` | Panel Y |

## الوضع المتكيف (الافتراضي)

`DistanceMode = Adaptive`: كل المسافات مضاعفات لمتوسط مدى آخر `RangeBars` شمعة (High-Low) على فريم الشارت، من بيانات السعر مباشرة من غير مؤشر. مثلاً `InitialStopLoss = 1.50` يعني ستوب = 1.5 × متوسط مدى الشمعة. القيمة الحالية للوحدة بتظهر في سطر Spread في الداشبورد (`unit`). ملف Balanced على الوضع ده مع `TradingMode = Single` ولوت بنسبة مخاطرة 0.5%. ملفي Conservative و Aggressive لسه على وضع السعر الثابت. الجداول تحت بتاعة ملفات SET مكتوبة لوضع السعر الثابت.

## 3. ملفات الـ SET

| | Conservative | Balanced | Aggressive |
|---|---|---|---|
| وضع الاتجاه | Single | Hedging | Hedging |
| اللوت | 0.01 | 0.03 | 0.05 |
| أقصى صفقات لكل اتجاه | 3 | 5 | 5 |
| أقصى لوت إجمالي | 0.05 | 0.30 | 0.50 |
| مسافة الأوامر / خطوة التعزيز | 0.40 | 0.30 | 0.25 |
| التريلنج (بداية / مسافة) | 0.30 / 0.20 | 0.30 / 0.15 | 0.25 / 0.12 |
| حد الدروداون | 3% | 15% | 8% |
| حد الخسارة اليومي | مقفول | مقفول | مقفول |
| الهدف اليومي | 100% | 100% | 100% |
| خسائر متتالية | 4 | مقفول | 8 |

القيم دي نقطة بداية للتجربة، مش نتيجة باك تست. لو ملف الـ SET ما حمّلش قيم الـ true/false صح عندك، ظبطها بإيدك من نافذة الإعدادات.

## 4. التركيب

1. في MT4: `File > Open Data Folder`.
2. انسخ ملف `.mq4` في `MQL4/Experts`، وملفات `.set` في `MQL4/Presets`.
3. افتح الملف في MetaEditor ودوس F7 (Compile).
4. في MT4 فعّل زرار **AutoTrading**.
5. افتح شارت XAUUSD على **M1** واسحب الإكسبيرت عليه، وفعّل `Allow live trading`.
6. من تبويب Inputs دوس `Load` واختار ملف الـ SET.
7. اتأكد إن سطر Status في الداشبورد بيقول `TRADING`.

## 5. الباك تست (Strategy Tester)

1. `View > Strategy Tester`، واختار الإكسبيرت والرمز XAUUSD والفريم M1.
2. Model: **Every tick**. جودة التيكات في MT4 محاكاة من M1، فالنتيجة تقريبية لاستراتيجية بتتحرك بسنتات. لو عندك بيانات تيك حقيقية (مثلاً عن طريق Tick Data Suite) استخدمها.
3. Spread: حط سبريد حسابك الحقيقي (50–60 نقطة عندك) مش `Current`.
4. خلي `StartTradingOnLoad = true`.
5. فعّل **Visual mode** لو عايز تجرب زراير الداشبورد (بتتنفذ مع التيك اللي بعد الضغطة).
6. الباك تست مش بيحاكي الانزلاق ولا رفض التعديلات، فتوقع نتيجة الحقيقي أضعف. جرب على ديمو أسبوعين على الأقل قبل أي حساب حقيقي.

## 6. قائمة الاختبار

**الأوامر المعلقة**
- [ ] عند البداية بيتحط باي استوب وسيل استوب واحد لكل اتجاه، وكل واحد عليه ستوب 0.50$.
- [ ] السعر ينزل: الباي استوب ينزل وراه. السعر يطلع ناحيته: يفضل ثابت ويتنفذ.
- [ ] السيل استوب بيعمل العكس.
- [ ] عدد التعديلات في تبويب Journal معقول (مش تعديل كل تيك).
- [ ] مفيش أكتر من أمر معلق واحد لكل اتجاه في أي لحظة.

**البريك إيفن**
- [ ] بعد ربح 0.20$ الستوب يروح للدخول + 0.05$.
- [ ] مع عمولة، مستوى البريك إيفن أبعد بقيمة العمولة.
- [ ] الستوب عمره ما يرجع لورا.

**التريلنج**
- [ ] يبدأ بعد 0.30$ ربح، والستوب على بُعد 0.15$ من السعر.
- [ ] التعديل بيحصل بس لما التحسن يوصل 0.05$.
- [ ] وضع ATR: المسافة = ATR × 1.5.
- [ ] وضع Basket: السلة تتقفل لما ربحها ينزل لـ 60% من أعلى ربح وصلته (بعد ما تعدي 3$).

**التعزيز**
- [ ] أمر التعزيز بيتحط بس لما السلة رابحة وآخر صفقة مؤمّنة.
- [ ] المسافة بين كل دخولين = `GridStep`، ومفيش دخولين على نفس المستوى.
- [ ] العدد ما يعديش `MaxBuyPositions` / `MaxSellPositions`.
- [ ] لو السلة بقت خسرانة، أمر التعزيز بيتمسح ومفيش إضافة.

**الانعكاس**
- [ ] Single: مفيش أمر عكسي طول ما فيه سلة مفتوحة.
- [ ] Close and Reverse: تنفيذ العكسي بيقفل السلة القديمة.
- [ ] Hedging: السلتين مفتوحتين وكل واحدة بتتدار لوحدها.

**الحماية**
- [ ] سبريد أعلى من `MaxSpreadPrice`: مفيش أوامر جديدة.
- [ ] حد الخسارة اليومي والهدف اليومي بيقفلوا ويوقفوا لحد اليوم اللي بعده.
- [ ] حد الدروداون بيقفل ويوقف (يرجع بـ START أو اليوم اللي بعده).
- [ ] بعد 5 خسائر متتالية الدخول بيقف.
- [ ] 30 ثانية انتظار بعد كل صفقة خسرانة.
- [ ] الإجمالي ما يعديش `MaxTotalPositions` و `MaxTotalLots`.

**الاعتمادية**
- [ ] اقفل MT4 وافتحه وفيه صفقات: الإكسبيرت يكمل إدارتها من غير أوامر مكررة.
- [ ] كل زرار في الداشبورد بيعمل وظيفته، و EMERGENCY STOP بيقفل كل حاجة ويوقف.
- [ ] الإكسبيرت ما بيلمسش صفقات برّه الـ Magic Number بتاعه.

## ملاحظات مهمة

- **الستوكاستيك:** المواصفات بتشير لفيديو مرجعي مش متاح عندي، فالفلتر اتعمل بالإعدادات المكتوبة (5,3,3) على الشموع المقفولة، وهو مقفول افتراضياً.
- **فلتر الأخبار:** أوقات يومية بتكتبها بإيدك (`NewsTimes`)، مش تقويم اقتصادي تلقائي.
- **جلسات التداول:** ساعاتها بتوقيت GMT، فلازم تظبط `ServerGMTOffset` على فرق توقيت سيرفر الوسيط.
- **زرار START** بيفك قفل الدروداون والخسائر المتتالية، ومش بيفك حدود اليوم (دي بترجع لوحدها اليوم اللي بعده).
- **زرار DELETE PENDING** بيوقف الدخول الجديد كمان، لأن الأوامر كانت هتتحط تاني في التيك اللي بعده.
- حد الخسائر المتتالية (5) مع ستوب 0.50$ ممكن يقفل الإكسبيرت بسرعة في السوق العرضي؛ ده المطلوب في المواصفات، وتقدر تكبّره أو تقفله بـ 0.
