//+------------------------------------------------------------------+
//|                                              GoldStopPyramid.mq4 |
//|  XAUUSD (3-digit) stop-order pyramid EA with trading dashboard   |
//|                                                                  |
//|  START places a BUY STOP above and a SELL STOP below the price.  |
//|  When one fills:                                                 |
//|   - add-on stop orders are placed in the same direction          |
//|   - all positions of that side share ONE unified, trailing SL    |
//|   - the opposite stop order trails behind the price              |
//|  When the opposite order fills, the old side is left to its SL.  |
//+------------------------------------------------------------------+
#property copyright "GoldStopPyramid"
#property version   "1.00"
#property strict
#property description "Gold stop-order pyramid: Buy Stop / Sell Stop straddle, add-ons,"
#property description "unified trailing stop, trailing opposite order, pro dashboard."

//--- colors
#define C_BG        C'18,22,30'
#define C_HEADER    C'30,38,54'
#define C_SECTION   C'24,29,40'
#define C_BORDER    C'52,62,84'
#define C_TEXT      C'205,212,225'
#define C_DIM       C'125,135,155'
#define C_GOLD      C'240,190,70'
#define C_GREEN     C'38,166,120'
#define C_RED       C'214,68,80'
#define C_BLUE      C'56,120,210'
#define C_BTN       C'46,56,78'
#define C_EDIT_BG   C'10,13,19'

#define MAX_ROWS    6
#define PANEL_W     372

//--- distance kinds
#define D_ENTRY     0   // straddle: pending distance from price
#define D_STEP      1   // distance between add-on orders
#define D_SL        2   // stop-loss distance of each new order
#define D_TSTART    3   // profit of first position that starts trailing
#define D_TDIST     4   // unified trailing distance
#define D_OPP       5   // opposite pending order: distance kept behind price
#define D_TSTEP     6   // minimum move before SL / pending is modified

//--- enums
enum ENUM_DIST_MODE
  {
   DIST_USD    = 0,  // Fixed - price dollars (2.5 = $2.50 move)
   DIST_POINTS = 1,  // Fixed - points (2500 = $2.50 on 3-digit gold)
   DIST_ATR    = 2   // Automatic - ATR x multiplier
  };

enum ENUM_LOT_MODE
  {
   LOT_FIXED    = 0, // Fixed - every order uses the base lot
   LOT_DECREASE = 1, // Decreasing - each add-on = previous / LotFactor
   LOT_INCREASE = 2  // Increasing - each add-on = previous x LotFactor
  };

enum ENUM_SL_MODE
  {
   SL_BY_MONEY    = 0, // Money: fixed loss per order, scaled with the balance
   SL_BY_DISTANCE = 1  // Distance: SL distance from the DISTANCES section
  };

enum ENUM_ENTRY_LEVEL
  {
   LEVEL_RANGE    = 0, // Breakout: highest high / lowest low of the last N bars
   LEVEL_SWING    = 1, // Breakout: nearest swing high above / swing low below price
   LEVEL_DISTANCE = 2  // Fixed distance from the current price (Entry distance)
  };

//--- inputs
input string          _s0 = "===== ENTRY LEVELS (chart timeframe) =====";
input ENUM_ENTRY_LEVEL EntryLevelMode  = LEVEL_RANGE;    // Where Buy Stop / Sell Stop are placed
input int             BreakoutBars     = 20;             // Range: number of closed bars
input int             SwingStrength    = 3;              // Swing: bars on each side of a swing
input int             SwingLookback    = 200;            // Swing: bars to search
input double          BreakoutBuffer_USD = 0.30;         // Extra distance beyond the level ($ price)
input bool            AddOnBreakoutStart = true;         // Add-on orders on breakout levels when EA is first loaded
input bool            ShowBreakoutLines = true;          // Draw the breakout levels on the chart

input string          _s1 = "===== LOT =====";
input double          BaseLot          = 0.03;           // Base lot (first order) - editable on panel
input bool            AutoLotStart     = true;          // AUTO LOT state when EA is first loaded
input double          AutoLotMoney     = 1000;           // Auto lot: for every this much balance...
input double          AutoLotPerMoney  = 0.01;           // ...the base lot grows by this much
input ENUM_LOT_MODE   LotMode          = LOT_FIXED;   // Add-on lot calculation
input double          LotFactor        = 1.5;            // Factor for decreasing / increasing lots
input int             MaxPositions     = 4;              // Max positions per side (first + add-ons)

input string          _s1b = "===== STOP LOSS =====";
input ENUM_SL_MODE    StopLossMode     = SL_BY_MONEY;    // How the stop-loss is set
input double          SLMoneyLoss      = 0.50;           // Money mode: loss per order in account money...
input double          SLMoneyPer       = 1000;           // ...for every this much balance

input bool            UseBreakEven     = true;           // Jump SL to break-even once the spread is covered
input double          BE_TriggerUSD    = 0.10;           // Net profit ($ price) needed before the jump
input double          BE_LockUSD       = 0.00;           // Profit locked at break-even ($ price, 0 = entry price)

input string          _s2 = "===== DISTANCE MODE =====";
input ENUM_DIST_MODE  DistanceMode     = DIST_USD;       // Which distance set below is used

input string          _s3 = "===== DISTANCES: PRICE DOLLARS =====";
input double          Entry_USD        = 1.50;           // Buy/Sell Stop distance from price
input double          AddStep_USD      = 2.00;           // Distance between add-on orders
input double          SL_USD           = 0.50;           // Stop-loss distance of each order
input double          TrailStart_USD   = 2.00;           // Net profit that starts the trailing (0 = as soon as the spread is covered)
input double          TrailDist_USD    = 2.50;           // Unified trailing distance
input double          OppDist_USD      = 2.00;           // Opposite order distance behind price
input double          TrailStep_USD    = 0.30;           // Minimum move before modifying

input string          _s4 = "===== DISTANCES: POINTS (3-digit gold) =====";
input double          Entry_Pts        = 1500;           // Buy/Sell Stop distance from price
input double          AddStep_Pts      = 2000;           // Distance between add-on orders
input double          SL_Pts           = 500;            // Stop-loss distance of each order
input double          TrailStart_Pts   = 2000;           // Net profit that starts the trailing (0 = as soon as the spread is covered)
input double          TrailDist_Pts    = 2500;           // Unified trailing distance
input double          OppDist_Pts      = 2000;           // Opposite order distance behind price
input double          TrailStep_Pts    = 300;            // Minimum move before modifying

input string          _s5 = "===== DISTANCES: ATR MULTIPLIERS =====";
input ENUM_TIMEFRAMES ATR_Timeframe    = PERIOD_M15;     // ATR timeframe
input int             ATR_Period       = 14;             // ATR period
input double          Entry_ATR        = 0.50;           // Buy/Sell Stop distance from price
input double          AddStep_ATR      = 0.80;           // Distance between add-on orders
input double          SL_ATR           = 1.20;           // Stop-loss distance of each order
input double          TrailStart_ATR   = 0.80;           // Net profit that starts the trailing (0 = as soon as the spread is covered)
input double          TrailDist_ATR    = 1.00;           // Unified trailing distance
input double          OppDist_ATR      = 0.80;           // Opposite order distance behind price
input double          TrailStep_ATR    = 0.10;           // Minimum move before modifying

input string          _s6 = "===== CYCLE =====";
input bool            UseOppositeOrder = true;           // Keep a trailing opposite stop order
input bool            AutoRestartStart = true;          // AUTO-RESTART state when EA is first loaded
input bool            StartOnLoad      = true;          // Start a cycle on load (use for backtests)
input double          CycleProfitUSD   = 0;              // Close everything at this floating profit (0 = off)

input string          _s7 = "===== PROTECTION =====";
input double          DailyLossLimit   = 0;              // Stop for the day at this loss in money (0 = off)
input double          DailyProfitTarget = 0;             // Stop for the day at this profit in money (0 = off)
input double          MaxSpreadUSD     = 0.60;           // Max spread for placing new orders ($ price)

input string          _s8 = "===== GENERAL =====";
input int             Slippage         = 50;             // Slippage (points)
input int             MagicNumber      = 240902;         // Magic number
input bool            ConfirmActions   = false;          // Ask before manual open / close
input int             PanelX           = 10;             // Panel X
input int             PanelY           = 22;             // Panel Y

//--- panel / cycle state
bool     g_inited      = false;
bool     g_running     = false;   // a cycle is allowed to place orders
bool     g_autoRestart = false;
bool     g_addBreakout = true;    // add-on orders: true = breakout level, false = Step distance
bool     g_autoLot     = false;   // base lot follows the balance
bool     g_hadPos      = false;   // this cycle already had a filled position
double   g_lot         = 0.03;
int      g_lockDay     = -1;      // day-of-year locked by the daily limit
string   g_status      = "Ready - press START, BUY or SELL";

//--- distances shown and edited on the panel, in the unit of DistanceMode
//    (dollars, points or ATR multipliers); they start from the inputs
double   g_d[7];
double   g_buf         = 0.10;    // breakout buffer ($ price)
double   g_slMoney     = 0.50;    // money-mode stop-loss per SLMoneyPer of balance
double   g_sig         = -1;      // fingerprint of the inputs the panel values came from
double   g_sigLot      = -1;

//--- throttles after a failed request
datetime g_nextSend    = 0;
datetime g_nextModify  = 0;

//--- breakout levels of the chart the EA is attached to
bool     g_lvOK        = false;
double   g_up          = 0;       // Buy Stop price (level + buffer + spread)
double   g_dn          = 0;       // Sell Stop price (level - buffer)

//--- live state
double   g_atr         = 0;
int      nB = 0, nS = 0;
double   lotsB = 0, lotsS = 0, pnlB = 0, pnlS = 0;
double   hiBLot = 0, loSLot = 0;                // lot of the newest position per side
double   hiB = 0, loB = 0, hiS = 0, loS = 0;   // highest / lowest open price per side
double   slB = 0, slS = 0;                     // unified SL per side (best existing)
double   wcB = 0, wcS = 0;                     // money result if the unified SL is hit
bool     noSLB = false, noSLS = false;
int      pendB = 0, pendS = 0, g_dup = 0;
double   pendBPrice = 0, pendSPrice = 0, pendBLot = 0, pendSLot = 0, pendBSL = 0, pendSSL = 0;
double   g_todayClosed = 0;
datetime g_lastHist    = 0;
int      g_rowTicket[MAX_ROWS];
string   pfx = "GSPY_";

//+------------------------------------------------------------------+
string GV(string name) { return "GSPY_" + Symbol() + "_" + IntegerToString(MagicNumber) + "_" + name; }

void SaveState()
  {
   if(IsTesting()) return;
   GlobalVariableSet(GV("run"),  g_running ? 1 : 0);
   GlobalVariableSet(GV("auto"), g_autoRestart ? 1 : 0);
   GlobalVariableSet(GV("lot"),  g_lot);
   GlobalVariableSet(GV("alot"), g_autoLot ? 1 : 0);
   GlobalVariableSet(GV("addbo"), g_addBreakout ? 1 : 0);
   for(int i = 0; i < 7; i++) GlobalVariableSet(GV("d" + IntegerToString(i)), g_d[i]);
   GlobalVariableSet(GV("buf"), g_buf);
   GlobalVariableSet(GV("slm"), g_slMoney);
   GlobalVariableSet(GV("sig"), g_sig);
  }

// value of one distance input in the given mode
double InVal(int kind, int mode)
  {
   double usd = 0, pts = 0, mul = 0;
   switch(kind)
     {
      case D_ENTRY:  usd = Entry_USD;      pts = Entry_Pts;      mul = Entry_ATR;      break;
      case D_STEP:   usd = AddStep_USD;    pts = AddStep_Pts;    mul = AddStep_ATR;    break;
      case D_SL:     usd = SL_USD;         pts = SL_Pts;         mul = SL_ATR;         break;
      case D_TSTART: usd = TrailStart_USD; pts = TrailStart_Pts; mul = TrailStart_ATR; break;
      case D_TDIST:  usd = TrailDist_USD;  pts = TrailDist_Pts;  mul = TrailDist_ATR;  break;
      case D_OPP:    usd = OppDist_USD;    pts = OppDist_Pts;    mul = OppDist_ATR;    break;
      case D_TSTEP:  usd = TrailStep_USD;  pts = TrailStep_Pts;  mul = TrailStep_ATR;  break;
     }
   if(mode == DIST_POINTS) return pts;
   if(mode == DIST_ATR)    return mul;
   return usd;
  }

// changes whenever a distance-related input is changed in the EA settings
double InputSig()
  {
   double sig = DistanceMode * 1000.0 + StopLossMode * 100.0 + EntryLevelMode * 10.0;
   for(int i = 0; i < 7; i++) sig += InVal(i, DistanceMode) * (i + 1.37);
   sig += BreakoutBuffer_USD * 11.3 + SLMoneyLoss * 17.9;
   return sig;
  }

void LoadDistInputs()
  {
   for(int i = 0; i < 7; i++) g_d[i] = InVal(i, DistanceMode);
   g_buf     = BreakoutBuffer_USD;
   g_slMoney = SLMoneyLoss;
   g_sig     = InputSig();
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   if(!g_inited)
     {
      LoadDistInputs();
      g_sigLot      = BaseLot;
      g_lot         = NormLot(BaseLot);
      g_autoRestart = AutoRestartStart;
      g_autoLot     = AutoLotStart;
      g_addBreakout = AddOnBreakoutStart;
      g_running     = false;
      // restore the panel state after a terminal restart
      if(!IsTesting() && GlobalVariableCheck(GV("lot")))
        {
         g_running     = (GlobalVariableGet(GV("run"))  > 0.5);
         g_autoRestart = (GlobalVariableGet(GV("auto")) > 0.5);
         g_lot         = NormLot(GlobalVariableGet(GV("lot")));
         if(GlobalVariableCheck(GV("alot"))) g_autoLot = (GlobalVariableGet(GV("alot")) > 0.5);
         if(GlobalVariableCheck(GV("addbo"))) g_addBreakout = (GlobalVariableGet(GV("addbo")) > 0.5);
         // panel distances are restored only if the inputs are still the ones they were edited from
         if(GlobalVariableCheck(GV("sig")) && MathAbs(GlobalVariableGet(GV("sig")) - g_sig) < 0.0000001)
           {
            for(int i = 0; i < 7; i++)
               if(GlobalVariableCheck(GV("d" + IntegerToString(i)))) g_d[i] = GlobalVariableGet(GV("d" + IntegerToString(i)));
            if(GlobalVariableCheck(GV("buf"))) g_buf     = GlobalVariableGet(GV("buf"));
            if(GlobalVariableCheck(GV("slm"))) g_slMoney = GlobalVariableGet(GV("slm"));
           }
        }
      if(StartOnLoad) g_running = true;
      if(g_running)   g_status = "Running";
      g_inited = true;
     }
   else
     {
      // settings window (F7): changed inputs replace what was typed on the panel
      if(MathAbs(InputSig() - g_sig) > 0.0000001) LoadDistInputs();
      if(BaseLot != g_sigLot) { g_sigLot = BaseLot; g_lot = NormLot(BaseLot); }
     }
   if(Digits != 3)
      Print("GoldStopPyramid: tuned for 3-digit gold, this symbol has ", Digits,
            " digits. Dollar and ATR modes still work; check the POINTS inputs.");

   for(int i = 0; i < MAX_ROWS; i++) g_rowTicket[i] = -1;
   UpdateATR();
   UpdateLevels();
   CalcState();
   BuildPanel();
   RefreshPanel();
   EventSetTimer(1);
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   SaveState();
   ObjectsDeleteAll(0, pfx);
   ChartRedraw();
  }

void OnTick()
  {
   PollButtons();
   UpdateATR();
   Engine();
   CalcState();
   RefreshPanel();
  }

void OnTimer()
  {
   CalcState();
   RefreshPanel();
  }

//+------------------------------------------------------------------+
//| Dashboard clicks and edits                                       |
//+------------------------------------------------------------------+
void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
  {
   if(id == CHARTEVENT_OBJECT_ENDEDIT)
     {
      if(EditDistance(sparam)) return;
      if(sparam == pfx + "EdLot")
        {
         if(g_autoLot) g_status = "AUTO LOT is ON - turn it off to type a lot";
         else g_lot = NormLot(StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT)));
         SyncEdits();
         SaveState();
         RefreshPanel();
        }
      return;
     }
   if(id != CHARTEVENT_OBJECT_CLICK) return;
   if(StringFind(sparam, pfx) != 0)  return;
   if(ObjectGetInteger(0, sparam, OBJPROP_TYPE) != OBJ_BUTTON) return;
   HandleClick(sparam);
  }

//+------------------------------------------------------------------+
//| Strategy Tester (visual mode): OnChartEvent is never called      |
//| there, so pressed buttons are detected by reading their state.   |
//+------------------------------------------------------------------+
void PollButtons()
  {
   if(!IsTesting() || !IsVisualMode()) return;
   string clicked = "";
   for(int i = ObjectsTotal(0, -1, OBJ_BUTTON) - 1; i >= 0; i--)
     {
      string n = ObjectName(0, i, -1, OBJ_BUTTON);
      if(StringFind(n, pfx) != 0) continue;
      if(ObjectGetInteger(0, n, OBJPROP_STATE) != 0) { clicked = n; break; }
     }
   if(clicked != "") HandleClick(clicked);
  }

void HandleClick(const string sparam)
  {
   ObjectSetInteger(0, sparam, OBJPROP_STATE, false);

   double step = MathMax(MarketInfo(Symbol(), MODE_LOTSTEP), 0.01);
   CalcState();

   if(sparam == pfx + "BtnStart")      StartCycle();
   else if(sparam == pfx + "BtnStop")
     {
      g_running = false;
      DeletePendings(-1);
      g_status = "Stopped - pending orders removed, open trades keep their SL";
     }
   else if(sparam == pfx + "BtnAuto")  g_autoRestart = !g_autoRestart;
   else if(sparam == pfx + "BtnAddM")
     {
      g_addBreakout = !g_addBreakout;
      // waiting add-on orders are re-placed by the new rule on the next tick
      if(nB > 0) DeletePendings(OP_BUY);
      if(nS > 0) DeletePendings(OP_SELL);
      if(g_addBreakout && EntryLevelMode == LEVEL_DISTANCE)
         g_status = "Breakout add-ons need EntryLevelMode = Range or Swing - using Step";
     }
   else if(sparam == pfx + "BtnALot")  { g_autoLot = !g_autoLot; SyncEdits(); }
   else if(sparam == pfx + "BtnLotM" || sparam == pfx + "BtnLotP")
     {
      if(g_autoLot) g_status = "AUTO LOT is ON - turn it off to change the lot by hand";
      else
        {
         g_lot = NormLot(g_lot + (sparam == pfx + "BtnLotP" ? step : -step));
         SyncEdits();
        }
     }
   else if(sparam == pfx + "BtnBuy")   ManualOpen(OP_BUY);
   else if(sparam == pfx + "BtnSell")  ManualOpen(OP_SELL);
   else if(sparam == pfx + "BtnCAll")
     {
      if(Confirm("Close ALL trades and delete pending orders?"))
        {
         g_running = false;
         DeletePendings(-1);
         int n = CloseOrders(0);
         g_hadPos = false;
         g_status = "Closed " + IntegerToString(n) + " trade(s) - stopped";
        }
     }
   else if(sparam == pfx + "BtnCBuy")  { if(Confirm("Close all BUY trades?"))  g_status = "Closed " + IntegerToString(CloseOrders(1)) + " buy trade(s)"; }
   else if(sparam == pfx + "BtnCSell") { if(Confirm("Close all SELL trades?")) g_status = "Closed " + IntegerToString(CloseOrders(2)) + " sell trade(s)"; }
   else if(sparam == pfx + "BtnCWin")  { if(Confirm("Close all trades in profit?")) g_status = "Closed " + IntegerToString(CloseOrders(3)) + " winning trade(s)"; }
   else if(sparam == pfx + "BtnCPend")
     {
      g_running = false;
      DeletePendings(-1);
      g_status = "Pending orders deleted - stopped";
     }
   else
     {
      for(int i = 0; i < MAX_ROWS; i++)
         if(sparam == pfx + "RowX" + IntegerToString(i) && g_rowTicket[i] > 0)
           {
            if(CloseTicket(g_rowTicket[i])) g_status = "Closed #" + IntegerToString(g_rowTicket[i]);
            break;
           }
     }
   SaveState();
   CalcState();
   RefreshPanel();
  }

// field number -> distance kind (field 0 = Entry or breakout Buffer, field 2 = SL)
int FieldKind(int f)
  {
   int kinds[6] = {D_ENTRY, D_STEP, D_SL, D_TSTART, D_TDIST, D_OPP};
   return kinds[f];
  }

string FieldText(int f)
  {
   if(f == 0 && EntryLevelMode != LEVEL_DISTANCE) return DoubleToString(g_buf, 2);
   if(f == 2 && StopLossMode == SL_BY_MONEY)      return DoubleToString(g_slMoney, 2);
   return DoubleToString(g_d[FieldKind(f)], (DistanceMode == DIST_POINTS ? 0 : 2));
  }

// a distance field was edited on the panel; returns true if sparam was one of them
bool EditDistance(const string sparam)
  {
   for(int f = 0; f < 6; f++)
     {
      if(sparam != pfx + "EdD" + IntegerToString(f)) continue;
      double v = StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT));
      if(f == 0 && EntryLevelMode != LEVEL_DISTANCE) { if(v >= 0) g_buf = v; }      // buffer may be 0
      else if(v < 0 || (v == 0 && f != 3)) g_status = "Distance must be above 0 - kept the old value";   // T.start may be 0
      else if(f == 2 && StopLossMode == SL_BY_MONEY) g_slMoney = v;
      else g_d[FieldKind(f)] = v;
      SyncEdits();
      SaveState();
      UpdateLevels();
      RefreshPanel();
      return true;
     }
   return false;
  }

bool Confirm(string q)
  {
   if(!ConfirmActions || IsTesting()) return true;
   return (MessageBox(q, "GoldStopPyramid", MB_YESNO | MB_ICONQUESTION) == IDYES);
  }

void StartCycle()
  {
   if(g_lockDay == DayOfYear()) { g_status = "Daily limit reached - no new cycle today"; return; }
   g_running = true;
   g_status  = "Running - waiting for Buy Stop / Sell Stop";
   Engine();
  }

void ManualOpen(int type)
  {
   if(g_lockDay == DayOfYear()) { g_status = "Daily limit reached - no new trades today"; return; }
   int    n   = (type == OP_BUY) ? nB : nS;
   double lot = LotFor(n);
   if(!Confirm(StringFormat("%s %.2f lot %s at market?", (type == OP_BUY ? "BUY" : "SELL"), lot, Symbol()))) return;
   RefreshRates();
   double d  = SLDist();
   double sl = (type == OP_BUY) ? Ask - d : Bid + d;
   if(OpenMarket(type, lot, sl))
     {
      g_running = true;   // the engine now adds the add-on and opposite orders
      g_status  = (type == OP_BUY ? "Manual BUY opened - cycle running" : "Manual SELL opened - cycle running");
     }
  }

//+------------------------------------------------------------------+
//| DISTANCES                                                        |
//+------------------------------------------------------------------+
void UpdateATR()
  {
   if(DistanceMode != DIST_ATR) return;
   double a = iATR(Symbol(), ATR_Timeframe, ATR_Period, 1);
   if(a > 0) g_atr = a;
  }

double Dist(int kind)
  {
   if(kind < 0 || kind > 6) return Point;
   double v = g_d[kind];                                  // panel value, in the unit of DistanceMode
   if(DistanceMode == DIST_POINTS) v = g_d[kind] * Point;
   if(DistanceMode == DIST_ATR)
      v = (g_atr > 0) ? g_d[kind] * g_atr : InVal(kind, DIST_USD);   // dollars until ATR is ready

   // every distance that positions an order must respect the broker minimum
   if(kind != D_TSTART && kind != D_TSTEP)
     {
      double minD = MinDist();
      if(v < minD) v = minD;
     }
   if(v < Point) v = Point;
   return v;
  }

// money the stop-loss of one order may lose right now
double SLMoneyNow()
  {
   if(SLMoneyPer <= 0) return g_slMoney;
   return AccountBalance() / SLMoneyPer * g_slMoney;
  }

// stop-loss distance in price - the SAME for every order of the cycle.
// It is sized so that the FIRST order (base lot) loses SLMoneyNow() at its stop.
// example: balance 5000, 0.50 per 1000 -> 2.50; base lot 0.05 -> 0.50 of price for all orders
double SLDist()
  {
   double lot = LotFor(0);
   if(StopLossMode == SL_BY_DISTANCE || lot <= 0) return Dist(D_SL);
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   double tv = MarketInfo(Symbol(), MODE_TICKVALUE);
   if(ts <= 0 || tv <= 0) return Dist(D_SL);
   double d    = SLMoneyNow() / (lot * tv / ts);
   double minD = MinDist();
   if(d < minD) d = minD;   // the broker minimum wins: the real loss is then larger than asked
   return d;
  }

// broker stop level plus the current spread, with a small margin
double MinDist()
  {
   return MarketInfo(Symbol(), MODE_STOPLEVEL) * Point + (Ask - Bid) + 2 * Point;
  }

string DistModeName()
  {
   if(DistanceMode == DIST_POINTS) return "POINTS";
   if(DistanceMode == DIST_ATR)    return "ATR";
   return "DOLLARS";
  }

//+------------------------------------------------------------------+
//| BREAKOUT LEVELS - always from the chart timeframe, closed bars   |
//+------------------------------------------------------------------+
// most recent confirmed swing high above ref / swing low below ref, 0 if none
double SwingLevel(bool high, double ref)
  {
   int n     = MathMax(1, SwingStrength);
   int limit = MathMin(SwingLookback, Bars - n - 2);
   for(int i = n + 1; i <= limit; i++)
     {
      bool ok = true;
      if(high)
        {
         double h = High[i];
         if(h <= ref) continue;
         for(int k = 1; k <= n; k++)
            if(High[i - k] >= h || High[i + k] > h) { ok = false; break; }
         if(ok) return h;
        }
      else
        {
         double l = Low[i];
         if(l >= ref) continue;
         for(int k = 1; k <= n; k++)
            if(Low[i - k] <= l || Low[i + k] < l) { ok = false; break; }
         if(ok) return l;
        }
     }
   return 0;
  }

void UpdateLevels()
  {
   g_lvOK = false;
   if(EntryLevelMode == LEVEL_DISTANCE) return;
   int nb = MathMax(2, BreakoutBars);
   if(Bars < nb + 3) return;

   double hi = High[iHighest(Symbol(), 0, MODE_HIGH, nb, 1)];
   double lo = Low[iLowest(Symbol(), 0, MODE_LOW, nb, 1)];
   if(EntryLevelMode == LEVEL_SWING)
     {
      // a swing that price has already crossed is not a breakout level any more
      double sh = SwingLevel(true, Bid);
      double sl = SwingLevel(false, Bid);
      if(sh > 0) hi = sh;
      if(sl > 0) lo = sl;
     }
   if(hi <= 0 || lo <= 0) return;
   // chart bars are Bid prices: a Buy Stop triggers on Ask, so add the spread
   g_up   = NormalizeDouble(hi + g_buf + (Ask - Bid), Digits);
   g_dn   = NormalizeDouble(lo - g_buf, Digits);
   g_lvOK = true;
  }

void HLine(string name, double price, color clr, string text)
  {
   if(ObjectFind(0, name) < 0)
     {
      ObjectCreate(0, name, OBJ_HLINE, 0, 0, price);
      ObjectSetInteger(0, name, OBJPROP_STYLE, STYLE_DASH);
      ObjectSetInteger(0, name, OBJPROP_WIDTH, 1);
      ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, name, OBJPROP_BACK, true);
     }
   ObjectSetDouble(0, name, OBJPROP_PRICE, price);
   ObjectSetInteger(0, name, OBJPROP_COLOR, clr);
   ObjectSetString(0, name, OBJPROP_TEXT, text);
  }

//+------------------------------------------------------------------+
//| ENGINE (every tick)                                              |
//+------------------------------------------------------------------+
void Engine()
  {
   UpdateLevels();
   CalcState();
   if(g_dup > 0) { DeleteTicket(g_dup); CalcState(); }

   // open positions are always protected, even when the cycle is stopped
   ManageBasket(OP_BUY);
   ManageBasket(OP_SELL);

   if(CheckLimits()) return;
   if(!g_running)    return;

   //--- flat
   if(nB == 0 && nS == 0)
     {
      if(g_hadPos)
        {
         // cycle finished: clean up, then restart or wait
         g_hadPos = false;
         DeletePendings(-1);
         if(!g_autoRestart)
           {
            g_running = false;
            g_status  = "Cycle finished - press START for a new one";
            SaveState();
           }
         else g_status = "Cycle finished - restarting";
         return;
        }
      EnsureStraddle();
      return;
     }

   //--- at least one side is open
   g_hadPos = true;
   ManagePending(OP_BUY);
   ManagePending(OP_SELL);
  }

//+------------------------------------------------------------------+
//| Flat: keep one Buy Stop above and one Sell Stop below the price  |
//+------------------------------------------------------------------+
void EnsureStraddle()
  {
   double lot = LotFor(0);
   double md  = MinDist();
   bool spreadOK = (Ask - Bid <= MaxSpreadUSD);

   // breakout mode: both orders sit on the chart levels and follow them bar by bar
   double up = g_lvOK ? g_up : Ask + Dist(D_ENTRY);
   double dn = g_lvOK ? g_dn : Bid - Dist(D_ENTRY);
   double stp = Dist(D_TSTEP);

   if(pendB == 0)      { if(spreadOK) PlacePending(OP_BUYSTOP, up, lot); }
   else if(g_lvOK && MathAbs(pendBPrice - up) > stp && up >= Ask + md) ModifyPending(pendB, up);

   if(pendS == 0)      { if(spreadOK) PlacePending(OP_SELLSTOP, dn, lot); }
   else if(g_lvOK && MathAbs(pendSPrice - dn) > stp && dn <= Bid - md) ModifyPending(pendS, dn);

   if(pendB > 0 && pendS > 0)
      g_status = g_lvOK ? "Running - orders on the breakout levels" : "Running - waiting for Buy Stop / Sell Stop";
   else if(!spreadOK) g_status = "Spread too high - waiting";
  }

//+------------------------------------------------------------------+
//| One pending order per side:                                      |
//|  side open  -> add-on order ahead of the newest position (static)|
//|  side empty -> opposite order that trails behind the price       |
//+------------------------------------------------------------------+
void ManagePending(int side)
  {
   bool   buy    = (side == OP_BUY);
   int    n      = buy ? nB : nS;
   int    ticket = buy ? pendB : pendS;
   double price  = buy ? pendBPrice : pendSPrice;
   double lot    = buy ? pendBLot : pendSLot;

   if(n > 0)
     {
      //--- add-on role
      if(n >= MaxPositions) { if(ticket > 0) DeleteTicket(ticket); return; }
      double want = LotFor(n);
      double st = Dist(D_STEP), md = MinDist();
      // Step rule: a fixed distance beyond the newest position.
      // Breakout rule: the next chart level, but never closer than Step to the newest position.
      bool   onLevel = (g_addBreakout && g_lvOK);
      double p = buy ? hiB + st : loS - st;
      if(onLevel) p = buy ? MathMax(p, g_up) : MathMin(p, g_dn);
      if(ticket > 0)
        {
         if(MathAbs(lot - want) > 0.00001) { DeleteTicket(ticket); return; }   // wrong size: replaced next tick
         // Step orders stay where they are; breakout orders follow their level
         bool room = buy ? (p >= Ask + md) : (p <= Bid - md);
         if(onLevel && room && MathAbs(price - p) > Dist(D_TSTEP)) ModifyPending(ticket, p);
         return;
        }
      if(Ask - Bid > MaxSpreadUSD) return;
      p = buy ? MathMax(p, Ask + md) : MathMin(p, Bid - md);
      PlacePending(buy ? OP_BUYSTOP : OP_SELLSTOP, p, want);
      return;
     }

   //--- opposite role (this side is empty, the other side is open)
   if(!UseOppositeOrder) { if(ticket > 0) DeleteTicket(ticket); return; }
   double want = LotFor(0);
   if(ticket > 0 && MathAbs(lot - want) > 0.00001) { DeleteTicket(ticket); return; }

   double opp     = Dist(D_OPP);
   double desired = buy ? Ask + opp : Bid - opp;
   // breakout mode: use the chart level when it is closer to the price than OppDist
   double mdO = MinDist();
   if(g_lvOK && buy  && g_up >= Ask + mdO) desired = MathMin(desired, g_up);
   if(g_lvOK && !buy && g_dn <= Bid - mdO) desired = MathMax(desired, g_dn);
   if(ticket == 0)
     {
      if(Ask - Bid > MaxSpreadUSD) return;
      PlacePending(buy ? OP_BUYSTOP : OP_SELLSTOP, desired, want);
      return;
     }
   // ratchet: a Buy Stop only moves down, a Sell Stop only moves up - always toward the price
   double stp = Dist(D_TSTEP);
   if(buy  && desired < price - stp) ModifyPending(ticket, desired);
   if(!buy && desired > price + stp) ModifyPending(ticket, desired);
  }

//+------------------------------------------------------------------+
//| Unified stop: every position of a side gets the same SL.         |
//| It follows the newest add-on and the trailing, never moves back. |
//+------------------------------------------------------------------+
void ManageBasket(int side)
  {
   bool buy = (side == OP_BUY);
   if(buy ? nB == 0 : nS == 0) return;
   if(TimeCurrent() < g_nextModify) return;

   double slD = SLDist(), tS = Dist(D_TSTART), tD = Dist(D_TDIST), stp = Dist(D_TSTEP);
   double minD = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;
   double target;

   // break-even jump: needs a little room, a stop cannot sit on the current price
   double beTrig = MathMax(BE_TriggerUSD, BE_LockUSD + minD + 2 * Point);

   if(buy)
     {
      target = hiB - slD;                                        // newest add-on risks slD
      // newest position has covered the spread (+trigger): the whole basket can no longer lose
      if(UseBreakEven && Bid - hiB >= beTrig) target = MathMax(target, hiB + BE_LockUSD);
      // Bid - open is profit AFTER the spread: at 0 the spread is exactly covered
      if(Bid - loB >= tS) target = MathMax(target, Bid - tD);    // trailing
      if(slB > 0 && target < slB + stp) target = slB;            // never back, ignore tiny moves
      target = NormalizeDouble(target, Digits);
      if(Bid - target < minD) return;
     }
   else
     {
      target = loS + slD;
      if(UseBreakEven && loS - Ask >= beTrig) target = MathMin(target, loS - BE_LockUSD);
      if(hiS - Ask >= tS) target = MathMin(target, Ask + tD);
      if(slS > 0 && target > slS - stp) target = slS;
      target = NormalizeDouble(target, Digits);
      if(target - Ask < minD) return;
     }

   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      if(OrderType() != side) continue;
      double sl = OrderStopLoss();
      bool need = (sl == 0) || (buy ? target - sl > Point / 2 : sl - target > Point / 2);
      if(!need) continue;
      ResetLastError();
      if(!OrderModify(OrderTicket(), OrderOpenPrice(), target, OrderTakeProfit(), 0, clrAqua))
        {
         int err = GetLastError();
         if(err != 1)   // 1 = nothing to change
           {
            Print("GoldStopPyramid: unified SL modify failed #", OrderTicket(), " error ", err);
            g_nextModify = TimeCurrent() + 3;
            return;
           }
        }
     }
  }

//+------------------------------------------------------------------+
//| Daily limits and cycle profit target. Returns true if it stopped.|
//+------------------------------------------------------------------+
bool CheckLimits()
  {
   double floating = pnlB + pnlS;

   if(CycleProfitUSD > 0 && (nB + nS) > 0 && floating >= CycleProfitUSD)
     {
      DeletePendings(-1);
      CloseOrders(0);
      g_status = "Cycle profit target hit: " + MoneyStr(floating);
      return true;   // the flat branch ends the cycle on the next tick
     }

   if(DailyLossLimit <= 0 && DailyProfitTarget <= 0) return false;
   if(g_lockDay == DayOfYear()) return !g_running;

   double today = TodayClosed() + floating;
   bool lossHit = (DailyLossLimit > 0    && today <= -DailyLossLimit);
   bool winHit  = (DailyProfitTarget > 0 && today >=  DailyProfitTarget);
   if(!lossHit && !winHit) return false;

   DeletePendings(-1);
   CloseOrders(0);
   g_running = false;
   g_hadPos  = false;
   g_lockDay = DayOfYear();
   g_status  = (lossHit ? "Daily LOSS limit hit - stopped for today" : "Daily PROFIT target hit - stopped for today");
   SaveState();
   return true;
  }

double TodayClosed()
  {
   if(TimeCurrent() - g_lastHist < 2) return g_todayClosed;
   g_lastHist = TimeCurrent();
   datetime dayStart = iTime(Symbol(), PERIOD_D1, 0);
   double sum = 0;
   for(int i = OrdersHistoryTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderSymbol() != Symbol() || OrderMagicNumber() != MagicNumber) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      if(OrderCloseTime() < dayStart) continue;
      sum += OrderProfit() + OrderSwap() + OrderCommission();
     }
   g_todayClosed = sum;
   return sum;
  }

//+------------------------------------------------------------------+
//| ORDER HELPERS                                                    |
//+------------------------------------------------------------------+
bool IsMine()
  {
   return (OrderSymbol() == Symbol() && OrderMagicNumber() == MagicNumber);
  }

bool PlacePending(int type, double price, double lot)
  {
   if(TimeCurrent() < g_nextSend) return false;
   if(!IsTradeAllowed()) { g_status = "Trading not allowed (AutoTrading button?)"; return false; }
   RefreshRates();
   bool   buy = (type == OP_BUYSTOP);
   double md  = MinDist();
   if(buy  && price < Ask + md) price = Ask + md;
   if(!buy && price > Bid - md) price = Bid - md;
   double slD = SLDist();
   double sl  = buy ? price - slD : price + slD;
   price = NormalizeDouble(price, Digits);
   sl    = NormalizeDouble(sl, Digits);
   lot   = NormLot(lot);

   ResetLastError();
   int ticket = OrderSend(Symbol(), type, lot, price, Slippage, sl, 0, "GSPY", MagicNumber, 0,
                          (buy ? clrDodgerBlue : clrOrangeRed));
   if(ticket > 0) return true;
   int err = GetLastError();
   g_status   = (buy ? "Buy Stop" : "Sell Stop") + " failed, error " + IntegerToString(err);
   g_nextSend = TimeCurrent() + 5;
   Print("GoldStopPyramid: pending OrderSend failed, error ", err, " price ", price, " sl ", sl, " lot ", lot);
   return false;
  }

bool ModifyPending(int ticket, double price)
  {
   if(TimeCurrent() < g_nextModify) return false;
   if(!OrderSelect(ticket, SELECT_BY_TICKET, MODE_TRADES)) return false;
   bool   buy = (OrderType() == OP_BUYSTOP);
   double md  = MinDist();
   // leave the order alone when the market is already inside the freeze zone
   double freeze = MarketInfo(Symbol(), MODE_FREEZELEVEL) * Point;
   double gap    = buy ? OrderOpenPrice() - Ask : Bid - OrderOpenPrice();
   if(gap <= freeze) return false;
   if(buy  && price < Ask + md) price = Ask + md;
   if(!buy && price > Bid - md) price = Bid - md;
   double slD = SLDist();
   double sl  = buy ? price - slD : price + slD;
   price = NormalizeDouble(price, Digits);
   sl    = NormalizeDouble(sl, Digits);
   if(MathAbs(price - OrderOpenPrice()) < Point) return false;

   ResetLastError();
   if(OrderModify(ticket, price, sl, 0, 0, clrYellow)) return true;
   int err = GetLastError();
   if(err != 1)
     {
      Print("GoldStopPyramid: pending modify failed #", ticket, " error ", err);
      g_nextModify = TimeCurrent() + 3;
     }
   return false;
  }

bool OpenMarket(int type, double lot, double sl)
  {
   if(!IsTradeAllowed()) { g_status = "Trading not allowed (AutoTrading button?)"; return false; }
   lot = NormLot(lot);
   if(AccountFreeMarginCheck(Symbol(), type, lot) <= 0 || GetLastError() == 134)
     { g_status = "Not enough margin for " + DoubleToString(lot, 2) + " lot"; return false; }
   double minD = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;

   for(int attempt = 0; attempt < 3; attempt++)
     {
      RefreshRates();
      double price = (type == OP_BUY) ? Ask : Bid;
      double s = sl;
      if(type == OP_BUY  && s > 0 && Bid - s < minD) s = Bid - minD;
      if(type == OP_SELL && s > 0 && s - Ask < minD) s = Ask + minD;
      if(s > 0) s = NormalizeDouble(s, Digits);
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NormalizeDouble(price, Digits), Slippage, s, 0,
                             "GSPY manual", MagicNumber, 0, (type == OP_BUY ? clrDodgerBlue : clrOrangeRed));
      if(ticket > 0) return true;
      int err = GetLastError();
      g_status = "OrderSend error " + IntegerToString(err);
      Print("GoldStopPyramid: market OrderSend failed, error ", err);
      if(err != 129 && err != 135 && err != 136 && err != 138 && err != 146) break;
      Sleep(300);
     }
   return false;
  }

bool CloseTicket(int ticket)
  {
   for(int attempt = 0; attempt < 3; attempt++)
     {
      if(!OrderSelect(ticket, SELECT_BY_TICKET, MODE_TRADES)) return false;
      if(OrderCloseTime() != 0) return true;
      if(OrderType() > OP_SELL) return DeleteTicket(ticket);
      RefreshRates();
      double price = (OrderType() == OP_BUY) ? Bid : Ask;
      ResetLastError();
      if(OrderClose(ticket, OrderLots(), NormalizeDouble(price, Digits), Slippage, clrWhite)) return true;
      int err = GetLastError();
      g_status = "Close error " + IntegerToString(err) + " #" + IntegerToString(ticket);
      Print("GoldStopPyramid: OrderClose failed #", ticket, " error ", err);
      Sleep(300);
     }
   return false;
  }

bool DeleteTicket(int ticket)
  {
   if(!OrderSelect(ticket, SELECT_BY_TICKET, MODE_TRADES)) return false;
   if(OrderType() <= OP_SELL) return false;
   ResetLastError();
   if(OrderDelete(ticket)) return true;
   Print("GoldStopPyramid: OrderDelete failed #", ticket, " error ", GetLastError());
   return false;
  }

// side: -1 all, OP_BUY = buy stops, OP_SELL = sell stops
void DeletePendings(int side)
  {
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t <= OP_SELL) continue;
      bool isBuyPend = (t == OP_BUYSTOP || t == OP_BUYLIMIT);
      if(side == OP_BUY && !isBuyPend) continue;
      if(side == OP_SELL && isBuyPend) continue;
      if(!OrderDelete(OrderTicket()))
         Print("GoldStopPyramid: OrderDelete failed #", OrderTicket(), " error ", GetLastError());
     }
  }

// filter: 0 all, 1 buys, 2 sells, 3 in profit  (market positions only)
int CloseOrders(int filter)
  {
   int closed = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      if(OrderType() > OP_SELL) continue;
      double p = OrderProfit() + OrderSwap() + OrderCommission();
      if(filter == 1 && OrderType() != OP_BUY)  continue;
      if(filter == 2 && OrderType() != OP_SELL) continue;
      if(filter == 3 && p <= 0) continue;
      if(CloseTicket(OrderTicket())) closed++;
     }
   return closed;
  }

//+------------------------------------------------------------------+
//| LOT HELPERS                                                      |
//+------------------------------------------------------------------+
double NormLot(double lot)
  {
   double minLot = MarketInfo(Symbol(), MODE_MINLOT);
   double maxLot = MarketInfo(Symbol(), MODE_MAXLOT);
   double step   = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(step <= 0)   step = 0.01;
   if(minLot <= 0) minLot = 0.01;
   if(maxLot <= 0) maxLot = 100;
   lot = MathFloor(lot / step + 0.0000001) * step;
   if(lot < minLot) lot = minLot;
   if(lot > maxLot) lot = maxLot;
   return NormalizeDouble(lot, 2);
  }

// base lot: typed on the panel, or grown with the balance when AUTO LOT is on
// example: AutoLotMoney 1000, AutoLotPerMoney 0.01, balance 3500 -> 0.03
double BaseLotNow()
  {
   if(!g_autoLot || AutoLotMoney <= 0 || AutoLotPerMoney <= 0) return NormLot(g_lot);
   return NormLot(MathFloor(AccountBalance() / AutoLotMoney) * AutoLotPerMoney);
  }

// lot of the order that will become position number n (0 = first) of a side
double LotFor(int n)
  {
   double f = MathMax(1.0, LotFactor);
   double b = BaseLotNow();
   double l = b;
   if(LotMode == LOT_DECREASE) l = b / MathPow(f, n);
   if(LotMode == LOT_INCREASE) l = b * MathPow(f, n);
   return NormLot(l);
  }

//+------------------------------------------------------------------+
//| LIVE STATE                                                       |
//+------------------------------------------------------------------+
void CalcState()
  {
   nB = 0; nS = 0; lotsB = 0; lotsS = 0; pnlB = 0; pnlS = 0;
   hiBLot = 0; loSLot = 0;
   hiB = 0; loB = 0; hiS = 0; loS = 0; slB = 0; slS = 0; wcB = 0; wcS = 0;
   noSLB = false; noSLS = false;
   pendB = 0; pendS = 0; g_dup = 0;
   pendBPrice = 0; pendSPrice = 0; pendBLot = 0; pendSLot = 0; pendBSL = 0; pendSSL = 0;
   for(int r = 0; r < MAX_ROWS; r++) g_rowTicket[r] = -1;

   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   double tv = MarketInfo(Symbol(), MODE_TICKVALUE);
   double k  = (ts > 0) ? tv / ts : 0;   // money per 1.00 lot per 1.0 of price
   int row = 0;

   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int    t    = OrderType();
      double op   = OrderOpenPrice(), sl = OrderStopLoss(), lots = OrderLots();
      double p    = OrderProfit() + OrderSwap() + OrderCommission();
      if(t == OP_BUY)
        {
         nB++; lotsB += lots; pnlB += p;
         if(hiB == 0 || op > hiB) { hiB = op; hiBLot = lots; }
         if(loB == 0 || op < loB) loB = op;
         if(sl > 0) { if(sl > slB) slB = sl; wcB += (sl - op) * lots * k; }
         else noSLB = true;
         if(row < MAX_ROWS) g_rowTicket[row++] = OrderTicket();
        }
      else if(t == OP_SELL)
        {
         nS++; lotsS += lots; pnlS += p;
         if(hiS == 0 || op > hiS) hiS = op;
         if(loS == 0 || op < loS) { loS = op; loSLot = lots; }
         if(sl > 0) { if(slS == 0 || sl < slS) slS = sl; wcS += (op - sl) * lots * k; }
         else noSLS = true;
         if(row < MAX_ROWS) g_rowTicket[row++] = OrderTicket();
        }
      else if(t == OP_BUYSTOP)
        {
         if(pendB == 0) { pendB = OrderTicket(); pendBPrice = op; pendBLot = lots; pendBSL = sl; }
         else g_dup = OrderTicket();
        }
      else if(t == OP_SELLSTOP)
        {
         if(pendS == 0) { pendS = OrderTicket(); pendSPrice = op; pendSLot = lots; pendSSL = sl; }
         else g_dup = OrderTicket();
        }
     }
  }

//+------------------------------------------------------------------+
//| DASHBOARD                                                        |
//+------------------------------------------------------------------+
string PriceStr(double p) { return (p > 0) ? DoubleToString(p, Digits) : "-"; }
string MoneyStr(double v) { return (v >= 0 ? "+" : "-") + DoubleToString(MathAbs(v), 2); }
string TableHeader()      { return StringFormat("%-4s %5s %9s %9s %9s", "Type", "Lot", "Open", "SL", "P/L"); }

void BuildPanel()
  {
   ObjectsDeleteAll(0, pfx);
   int x = PanelX, y = PanelY, w = PANEL_W;
   int hPos   = 30 + MAX_ROWS * 17;
   int hTotal = 30 + 70 + 62 + 188 + 48 + 54 + 108 + hPos + 6;
   Rect(pfx + "P_Bg", x, y, w, hTotal, C_BG, C_BORDER);

   //--- header
   Rect(pfx + "P_Hd", x, y, w, 30, C_HEADER, C_BORDER);
   Lbl(pfx + "P_Title", "GOLD STOP PYRAMID", x + 10, y + 7, C_GOLD, 11, "Arial Bold");
   Lbl(pfx + "P_Sym", Symbol(), x + 270, y + 9, C_DIM, 9, "Arial");
   y += 30;

   //--- account
   Lbl(pfx + "P_LBal", "Balance",  x + 10,  y + 8,  C_DIM, 8, "Arial");
   Lbl(pfx + "P_VBal", "",         x + 72,  y + 8,  C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LEq",  "Equity",   x + 195, y + 8,  C_DIM, 8, "Arial");
   Lbl(pfx + "P_VEq",  "",         x + 255, y + 8,  C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LPnl", "Floating", x + 10,  y + 28, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VPnl", "",         x + 72,  y + 28, C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LSpr", "Spread",   x + 195, y + 28, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VSpr", "",         x + 255, y + 28, C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LDay", "Today",    x + 10,  y + 48, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VDay", "",         x + 72,  y + 48, C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LSt",  "State",    x + 195, y + 48, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VSt",  "",         x + 255, y + 48, C_TEXT, 9, "Arial Bold");
   y += 70;

   //--- cycle control
   Rect(pfx + "P_SecC", x + 6, y, w - 12, 58, C_SECTION, C_BORDER);
   Btn(pfx + "BtnStart", "START", x + 14,  y + 8, 84, 24, C_GREEN, clrWhite, 9);
   Btn(pfx + "BtnStop",  "STOP",  x + 104, y + 8, 84, 24, C_RED,   clrWhite, 9);
   Btn(pfx + "BtnAuto",  "AUTO-RESTART: OFF", x + 194, y + 8, 164, 24, C_BTN, clrWhite, 8);
   Lbl(pfx + "P_Stat", "", x + 14, y + 38, C_GOLD, 8, "Arial");
   y += 62;

   //--- lot + distances
   Rect(pfx + "P_SecL", x + 6, y, w - 12, 184, C_SECTION, C_BORDER);
   Lbl(pfx + "P_LLot", "Base lot", x + 14, y + 12, C_DIM, 8, "Arial");
   Btn(pfx + "BtnLotM", "-", x + 70, y + 8, 22, 22, C_BTN, clrWhite, 10);
   Edt(pfx + "EdLot", "", x + 94, y + 8, 62, 22);
   Btn(pfx + "BtnLotP", "+", x + 158, y + 8, 22, 22, C_BTN, clrWhite, 10);
   Btn(pfx + "BtnALot", "AUTO LOT: OFF", x + 192, y + 8, 166, 22, C_BTN, clrWhite, 8);
   Lbl(pfx + "P_Lots",  "", x + 14, y + 38, C_TEXT, 8, "Consolas");
   Lbl(pfx + "P_Dist1", "", x + 14, y + 54, C_DIM,  8, "Consolas");
   Lbl(pfx + "P_Dist2", "", x + 14, y + 69, C_DIM,  8, "Consolas");
   // editable distances: 2 rows x 3 fields
   Lbl(pfx + "P_EdCap", "", x + 14, y + 86, C_GOLD, 7, "Arial Bold");
   string cap[6];
   cap[0] = (EntryLevelMode != LEVEL_DISTANCE) ? "Buffer" : "Entry";
   cap[1] = "Step";
   cap[2] = (StopLossMode == SL_BY_MONEY) ? "SL money" : "SL";
   cap[3] = "T.start";
   cap[4] = "T.dist";
   cap[5] = "Opposite";
   for(int f = 0; f < 6; f++)
     {
      int cx = x + 14 + (f % 3) * 116;
      int cy = y + 102 + (f / 3) * 26;
      Lbl(pfx + "P_EdL" + IntegerToString(f), cap[f], cx, cy + 4, C_DIM, 8, "Arial");
      Edt(pfx + "EdD" + IntegerToString(f), "", cx + 52, cy, 56, 22);
     }
   Btn(pfx + "BtnAddM", "ADD-ON ORDERS: STEP", x + 14, y + 156, 344, 22, C_BTN, clrWhite, 8);
   y += 188;

   //--- market buttons
   Btn(pfx + "BtnBuy",  "BUY NOW",  x + 6,   y + 4, 178, 36, C_GREEN, clrWhite, 12);
   Btn(pfx + "BtnSell", "SELL NOW", x + 188, y + 4, 178, 36, C_RED,   clrWhite, 12);
   y += 48;

   //--- close buttons
   Rect(pfx + "P_SecX", x + 6, y, w - 12, 50, C_SECTION, C_BORDER);
   Lbl(pfx + "P_LCl", "CLOSE", x + 14, y + 5, C_DIM, 7, "Arial Bold");
   Btn(pfx + "BtnCAll",  "ALL",     x + 14,  y + 20, 64, 22, C_BLUE, clrWhite, 8);
   Btn(pfx + "BtnCBuy",  "BUYS",    x + 84,  y + 20, 64, 22, C_BTN,  clrWhite, 8);
   Btn(pfx + "BtnCSell", "SELLS",   x + 154, y + 20, 64, 22, C_BTN,  clrWhite, 8);
   Btn(pfx + "BtnCWin",  "PROFIT",  x + 224, y + 20, 64, 22, C_BTN,  C_GREEN,  8);
   Btn(pfx + "BtnCPend", "PENDING", x + 294, y + 20, 64, 22, C_BTN,  C_GOLD,   8);
   y += 54;

   //--- baskets + pending orders
   Rect(pfx + "P_SecB", x + 6, y, w - 12, 104, C_SECTION, C_BORDER);
   Lbl(pfx + "P_BkB1", "", x + 14, y + 6,  C_GREEN, 8, "Consolas");
   Lbl(pfx + "P_BkB2", "", x + 14, y + 21, C_DIM,   8, "Consolas");
   Lbl(pfx + "P_BkS1", "", x + 14, y + 38, C_RED,   8, "Consolas");
   Lbl(pfx + "P_BkS2", "", x + 14, y + 53, C_DIM,   8, "Consolas");
   Lbl(pfx + "P_PdB",  "", x + 14, y + 70, C_TEXT,  8, "Consolas");
   Lbl(pfx + "P_PdS",  "", x + 14, y + 85, C_TEXT,  8, "Consolas");
   y += 108;

   //--- positions table
   Rect(pfx + "P_SecP", x + 6, y, w - 12, hPos, C_SECTION, C_BORDER);
   Lbl(pfx + "P_Th", TableHeader(), x + 14, y + 6, C_DIM, 8, "Consolas");
   for(int i = 0; i < MAX_ROWS; i++)
     {
      int ry = y + 24 + i * 17;
      Lbl(pfx + "P_Row" + IntegerToString(i), "", x + 14, ry, C_TEXT, 8, "Consolas");
      Btn(pfx + "RowX" + IntegerToString(i), "x", x + w - 30, ry - 1, 16, 15, C_RED, clrWhite, 7);
     }
   SyncEdits();
   ChartRedraw();
  }

void SyncEdits()
  {
   for(int f = 0; f < 6; f++) ObjectSetString(0, pfx + "EdD" + IntegerToString(f), OBJPROP_TEXT, FieldText(f));
   ObjectSetString(0, pfx + "EdLot", OBJPROP_TEXT, DoubleToString(BaseLotNow(), 2));
  }

void RefreshPanel()
  {
   RefreshRates();
   double floating = pnlB + pnlS;
   double spread   = Ask - Bid;

   //--- account
   SetTxt(pfx + "P_VBal", DoubleToString(AccountBalance(), 2), C_TEXT);
   SetTxt(pfx + "P_VEq",  DoubleToString(AccountEquity(), 2),  C_TEXT);
   SetTxt(pfx + "P_VPnl", MoneyStr(floating), (floating >= 0 ? C_GREEN : C_RED));
   SetTxt(pfx + "P_VSpr", DoubleToString(spread, 2) + " $", (spread > MaxSpreadUSD ? C_RED : C_TEXT));
   double today = TodayClosed() + floating;
   SetTxt(pfx + "P_VDay", MoneyStr(today), (today >= 0 ? C_GREEN : C_RED));
   SetTxt(pfx + "P_VSt",  g_running ? "RUNNING" : "STOPPED", g_running ? C_GREEN : C_DIM);

   //--- control
   ObjectSetString(0, pfx + "BtnAuto", OBJPROP_TEXT, g_autoRestart ? "AUTO-RESTART: ON" : "AUTO-RESTART: OFF");
   ObjectSetInteger(0, pfx + "BtnAuto", OBJPROP_BGCOLOR, g_autoRestart ? C_BLUE : C_BTN);
   SetTxt(pfx + "P_Stat", g_status, C_GOLD);

   //--- lot + distances
   if(g_autoLot) SyncEdits();   // the base lot follows the balance
   ObjectSetString(0, pfx + "BtnALot", OBJPROP_TEXT,
                   g_autoLot ? StringFormat("AUTO: %.2f per %.0f", AutoLotPerMoney, AutoLotMoney) : "AUTO LOT: OFF");
   ObjectSetInteger(0, pfx + "BtnALot", OBJPROP_BGCOLOR, g_autoLot ? C_BLUE : C_BTN);
   string lm = "Fixed:";
   if(LotMode == LOT_DECREASE) lm = "Decreasing /" + DoubleToString(MathMax(1.0, LotFactor), 2) + ":";
   if(LotMode == LOT_INCREASE) lm = "Increasing x" + DoubleToString(MathMax(1.0, LotFactor), 2) + ":";

   string seq = lm;
   int shown = MathMin(MathMax(1, MaxPositions), 6);
   for(int i = 0; i < shown; i++) seq += " " + DoubleToString(LotFor(i), 2);
   if(MaxPositions > shown) seq += " ...";
   SetTxt(pfx + "P_Lots", seq, C_TEXT);

   if(g_lvOK)
     {
      SetTxt(pfx + "P_Dist1", StringFormat("Breakout %s  BUY %s  SELL %s",
                                           (EntryLevelMode == LEVEL_SWING ? "swing" : "range"),
                                           PriceStr(g_up), PriceStr(g_dn)), C_GOLD);
      if(ShowBreakoutLines)
        {
         HLine(pfx + "LnUp", g_up, C_GREEN, "Buy Stop level");
         HLine(pfx + "LnDn", g_dn, C_RED,   "Sell Stop level");
        }
     }
   else
      SetTxt(pfx + "P_Dist1", StringFormat("[%s] Entry %.2f from price ($)", DistModeName(), Dist(D_ENTRY)), C_DIM);
   string slTxt = (StopLossMode == SL_BY_MONEY)
                  ? StringFormat("SL %.2f$=%.2f", SLMoneyNow(), SLDist())
                  : StringFormat("SL %.2f", Dist(D_SL));
   SetTxt(pfx + "P_Dist2", StringFormat("Step %.2f %s Trail %.2f/%.2f Opp %.2f",
                                        Dist(D_STEP), slTxt, Dist(D_TSTART), Dist(D_TDIST), Dist(D_OPP)), C_DIM);

   string unit = "PRICE $";
   if(DistanceMode == DIST_POINTS) unit = "POINTS";
   if(DistanceMode == DIST_ATR)    unit = "ATR x";
   SetTxt(pfx + "P_EdCap", "EDIT: DISTANCES IN " + unit + (StopLossMode == SL_BY_MONEY ?
          StringFormat("  |  SL = MONEY PER %.0f BALANCE", SLMoneyPer) : ""), C_GOLD);

   bool addLv = (g_addBreakout && g_lvOK);
   ObjectSetString(0, pfx + "BtnAddM", OBJPROP_TEXT,
                   addLv ? "ADD-ON ORDERS: BREAKOUT LEVEL (min Step)" : "ADD-ON ORDERS: STEP DISTANCE");
   ObjectSetInteger(0, pfx + "BtnAddM", OBJPROP_BGCOLOR, addLv ? C_BLUE : C_BTN);

   //--- baskets
   SetTxt(pfx + "P_BkB1", StringFormat("BUY  basket  %d pos  %.2f lot  P/L %s", nB, lotsB, MoneyStr(pnlB)),
          (nB > 0 ? C_GREEN : C_DIM));
   if(nB > 0)
      SetTxt(pfx + "P_BkB2", StringFormat("  unified SL %s   if hit: %s", PriceStr(slB),
                                          (noSLB ? "NO SL!" : MoneyStr(wcB))), (wcB >= 0 && !noSLB ? C_GREEN : C_GOLD));
   else SetTxt(pfx + "P_BkB2", "  -", C_DIM);

   SetTxt(pfx + "P_BkS1", StringFormat("SELL basket  %d pos  %.2f lot  P/L %s", nS, lotsS, MoneyStr(pnlS)),
          (nS > 0 ? C_RED : C_DIM));
   if(nS > 0)
      SetTxt(pfx + "P_BkS2", StringFormat("  unified SL %s   if hit: %s", PriceStr(slS),
                                          (noSLS ? "NO SL!" : MoneyStr(wcS))), (wcS >= 0 && !noSLS ? C_GREEN : C_GOLD));
   else SetTxt(pfx + "P_BkS2", "  -", C_DIM);

   //--- pending orders
   if(pendB > 0) SetTxt(pfx + "P_PdB", StringFormat("BUY STOP   %.2f @ %s  SL %s", pendBLot, PriceStr(pendBPrice), PriceStr(pendBSL)), C_TEXT);
   else          SetTxt(pfx + "P_PdB", "BUY STOP   none", C_DIM);
   if(pendS > 0) SetTxt(pfx + "P_PdS", StringFormat("SELL STOP  %.2f @ %s  SL %s", pendSLot, PriceStr(pendSPrice), PriceStr(pendSSL)), C_TEXT);
   else          SetTxt(pfx + "P_PdS", "SELL STOP  none", C_DIM);

   //--- positions table
   for(int i = 0; i < MAX_ROWS; i++)
     {
      string rn = pfx + "P_Row" + IntegerToString(i);
      string xn = pfx + "RowX" + IntegerToString(i);
      if(g_rowTicket[i] > 0 && OrderSelect(g_rowTicket[i], SELECT_BY_TICKET, MODE_TRADES))
        {
         double p = OrderProfit() + OrderSwap() + OrderCommission();
         string t = StringFormat("%-4s %5.2f %9s %9s %9s", (OrderType() == OP_BUY ? "BUY" : "SELL"), OrderLots(),
                                 PriceStr(OrderOpenPrice()), PriceStr(OrderStopLoss()), MoneyStr(p));
         SetTxt(rn, t, (p >= 0 ? C_GREEN : C_RED));
         ObjectSetInteger(0, xn, OBJPROP_TIMEFRAMES, OBJ_ALL_PERIODS);
        }
      else
        {
         SetTxt(rn, (i == 0 && nB + nS == 0) ? "No open trades" : " ", C_DIM);
         ObjectSetInteger(0, xn, OBJPROP_TIMEFRAMES, OBJ_NO_PERIODS);
        }
     }
   int extra = nB + nS - MAX_ROWS;
   SetTxt(pfx + "P_Th", TableHeader() + (extra > 0 ? "  +" + IntegerToString(extra) + " more" : ""), C_DIM);
   ChartRedraw();
  }

//+------------------------------------------------------------------+
//| OBJECT HELPERS                                                   |
//+------------------------------------------------------------------+
void Rect(string n, int x, int y, int w, int h, color bg, color border)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_RECTANGLE_LABEL, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_BORDER_TYPE, BORDER_FLAT);
   ObjectSetInteger(0, n, OBJPROP_COLOR, border);
   ObjectSetInteger(0, n, OBJPROP_BACK, false);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
  }

void Lbl(string n, string text, int x, int y, color clr, int size, string font)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_LABEL, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetString(0, n, OBJPROP_FONT, font);
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetString(0, n, OBJPROP_TEXT, (text == "" ? " " : text));
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
  }

void Btn(string n, string text, int x, int y, int w, int h, color bg, color txt, int size)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_BUTTON, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial Bold");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, n, OBJPROP_COLOR, txt);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, C_BORDER);
   ObjectSetInteger(0, n, OBJPROP_STATE, false);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
   ObjectSetInteger(0, n, OBJPROP_ZORDER, 10);
  }

void Edt(string n, string text, int x, int y, int w, int h)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_EDIT, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial Bold");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 9);
   ObjectSetInteger(0, n, OBJPROP_ALIGN, ALIGN_CENTER);
   ObjectSetInteger(0, n, OBJPROP_READONLY, false);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, C_EDIT_BG);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, C_BORDER);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
   ObjectSetInteger(0, n, OBJPROP_ZORDER, 10);
  }

void SetTxt(string n, string text, color clr)
  {
   ObjectSetString(0, n, OBJPROP_TEXT, (text == "" ? " " : text));
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
  }
//+------------------------------------------------------------------+
