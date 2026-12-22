//+------------------------------------------------------------------+
//|                                                 GoldSwingPro.mq4 |
//|        Swing High / Swing Low EA for XAUUSD + trading dashboard  |
//+------------------------------------------------------------------+
#property copyright "GoldSwingPro"
#property version   "1.00"
#property strict
#property description "Gold EA: swing high/low entries + pro dashboard"
#property description "Dashboard: BUY / SELL / close buttons, lot, SL, TP, live positions"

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
#define PANEL_W     352

//--- enums
enum ENUM_ENTRY_MODE
  {
   ENTRY_BREAKOUT = 0,  // Breakout: buy above swing high / sell below swing low
   ENTRY_REVERSAL = 1   // Reversal: buy bounce at swing low / sell rejection at swing high
  };

//--- inputs
input string          _s1 = "===== STRATEGY (SWING HIGH / LOW) =====";
input bool            AutoTradeOnStart = false;          // Auto trading ON when EA starts
input ENUM_ENTRY_MODE EntryMode        = ENTRY_BREAKOUT; // Entry mode
input int             SwingStrength    = 5;              // Bars on each side of a swing
input int             SwingLookback    = 300;            // Bars to search for swings
input double          ReversalZoneUSD  = 1.00;           // Reversal: touch tolerance ($ price)
input bool            UseTrendFilter   = true;           // Trade only with EMA trend
input int             TrendEMAPeriod   = 200;            // Trend EMA period
input ENUM_TIMEFRAMES TrendTimeframe   = PERIOD_CURRENT; // Trend EMA timeframe
input int             MaxAutoTrades    = 1;              // Max open auto trades

input string          _s2 = "===== AUTO SL / TP =====";
input double          SLBufferUSD      = 0.50;           // SL buffer beyond the swing ($ price)
input double          MinSL_USD        = 2.00;           // Minimum SL distance ($ price)
input double          MaxSL_USD        = 15.00;          // Maximum SL distance ($ price)
input double          RewardRisk       = 2.0;            // TP = SL distance x this

input string          _s3 = "===== LOT =====";
input double          StartLot         = 0.01;           // Lot shown on the panel
input bool            UseRiskLot       = false;          // Lot from risk % (needs SL)
input double          RiskPercent      = 1.0;            // Risk % of balance per trade

input string          _s4 = "===== MANUAL PANEL DEFAULTS =====";
input double          ManualSL_USD     = 5.00;           // Manual SL distance ($ price, 0 = none)
input double          ManualTP_USD     = 10.00;          // Manual TP distance ($ price, 0 = none)
input bool            ConfirmActions   = false;          // Ask before manual open / close

input string          _s5 = "===== TRADE MANAGEMENT =====";
input bool            UseBreakEven     = true;           // Move SL to break-even
input double          BE_TriggerUSD    = 4.00;           // Profit distance to trigger BE ($)
input double          BE_LockUSD       = 0.30;           // Profit locked at BE ($)
input bool            UseTrailing      = false;          // Trailing stop
input double          TrailStartUSD    = 6.00;           // Profit distance to start trailing ($)
input double          TrailDistUSD     = 4.00;           // Trailing distance ($)
input double          TrailStepUSD     = 0.50;           // Minimum SL move ($)

input string          _s6 = "===== GENERAL =====";
input double          MaxSpreadUSD     = 0.60;           // Max spread for auto entries ($ price)
input int             Slippage         = 30;             // Slippage (points)
input int             MagicNumber      = 240701;         // Magic number
input bool            ShowSwingLines   = true;           // Draw swing lines on chart
input int             PanelX           = 10;             // Panel X
input int             PanelY           = 22;             // Panel Y

//--- panel state (kept across timeframe changes)
bool     g_inited   = false;
bool     g_auto     = false;
bool     g_useRisk  = false;
double   g_lot      = 0.01;
double   g_slUSD    = 5.0;
double   g_tpUSD    = 10.0;

//--- swing state
bool     g_hasHigh  = false, g_hasLow = false;
double   g_swHigh   = 0,     g_swLow  = 0;
datetime g_swHighT  = 0,     g_swLowT = 0;
datetime g_usedHighT = 0,    g_usedLowT = 0;

//--- live state
datetime g_lastBar  = 0;
string   g_status   = "Ready";
int      g_buys = 0, g_sells = 0;
double   g_lotsB = 0, g_lotsS = 0, g_pnl = 0;
int      g_rowTicket[MAX_ROWS];
string   pfx = "GSP_";

//+------------------------------------------------------------------+
int OnInit()
  {
   if(!g_inited)
     {
      g_auto    = AutoTradeOnStart;
      g_useRisk = UseRiskLot;
      g_lot     = NormLot(StartLot);
      g_slUSD   = MathMax(0, ManualSL_USD);
      g_tpUSD   = MathMax(0, ManualTP_USD);
      g_inited  = true;
     }
   if(StringFind(Symbol(), "XAU") < 0 && StringFind(Symbol(), "GOLD") < 0)
      Print("GoldSwingPro: built for gold (XAUUSD). Current symbol: ", Symbol());

   for(int i = 0; i < MAX_ROWS; i++) g_rowTicket[i] = -1;
   g_lastBar = 0;
   UpdateSwings();
   BuildPanel();
   CalcState();
   RefreshPanel();
   EventSetTimer(1);
   return(INIT_SUCCEEDED);
  }

//+------------------------------------------------------------------+
void OnDeinit(const int reason)
  {
   EventKillTimer();
   ObjectsDeleteAll(0, pfx);
   ChartRedraw();
  }

//+------------------------------------------------------------------+
void OnTick()
  {
   PollButtons();
   ManageTrades();

   if(Time[0] != g_lastBar)
     {
      g_lastBar = Time[0];
      UpdateSwings();
      if(g_auto) CheckSignal();
      else       g_status = "Auto OFF - manual only";
     }
   CalcState();
   RefreshPanel();
  }

//+------------------------------------------------------------------+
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
      if(sparam == pfx + "EdLot")
         g_lot = NormLot(StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT)));
      if(sparam == pfx + "EdSL")
         g_slUSD = MathMax(0, StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT)));
      if(sparam == pfx + "EdTP")
         g_tpUSD = MathMax(0, StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT)));
      SyncEdits();
      RefreshPanel();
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

   if(sparam == pfx + "BtnAuto")
     {
      g_auto   = !g_auto;
      g_status = g_auto ? "Auto ON - waiting for signal" : "Auto OFF - manual only";
     }
   else if(sparam == pfx + "BtnRisk")  g_useRisk = !g_useRisk;
   else if(sparam == pfx + "BtnLotM")  { g_lot = NormLot(g_lot - step); SyncEdits(); }
   else if(sparam == pfx + "BtnLotP")  { g_lot = NormLot(g_lot + step); SyncEdits(); }
   else if(sparam == pfx + "BtnBuy")   ManualOpen(OP_BUY);
   else if(sparam == pfx + "BtnSell")  ManualOpen(OP_SELL);
   else if(sparam == pfx + "BtnCAll")  ManualClose(0, "Close ALL trades?");
   else if(sparam == pfx + "BtnCBuy")  ManualClose(1, "Close all BUY trades?");
   else if(sparam == pfx + "BtnCSell") ManualClose(2, "Close all SELL trades?");
   else if(sparam == pfx + "BtnCWin")  ManualClose(3, "Close all trades in profit?");
   else if(sparam == pfx + "BtnCLoss") ManualClose(4, "Close all trades in loss?");
   else
     {
      for(int i = 0; i < MAX_ROWS; i++)
         if(sparam == pfx + "RowX" + IntegerToString(i) && g_rowTicket[i] > 0)
           {
            if(CloseTicket(g_rowTicket[i])) g_status = "Closed #" + IntegerToString(g_rowTicket[i]);
            break;
           }
     }
   CalcState();
   RefreshPanel();
  }

//+------------------------------------------------------------------+
//| SWINGS                                                           |
//+------------------------------------------------------------------+
bool FindSwing(bool high, double &price, datetime &t)
  {
   int n     = MathMax(1, SwingStrength);
   int limit = MathMin(SwingLookback, Bars - n - 2);
   for(int i = n + 1; i <= limit; i++)
     {
      bool ok = true;
      if(high)
        {
         double h = High[i];
         for(int k = 1; k <= n; k++)
            if(High[i - k] >= h || High[i + k] > h) { ok = false; break; }
         if(ok) { price = h; t = Time[i]; return true; }
        }
      else
        {
         double l = Low[i];
         for(int k = 1; k <= n; k++)
            if(Low[i - k] <= l || Low[i + k] < l) { ok = false; break; }
         if(ok) { price = l; t = Time[i]; return true; }
        }
     }
   return false;
  }

void UpdateSwings()
  {
   g_hasHigh = FindSwing(true,  g_swHigh, g_swHighT);
   g_hasLow  = FindSwing(false, g_swLow,  g_swLowT);
   if(!ShowSwingLines) return;
   if(g_hasHigh) HLine(pfx + "LnHigh", g_swHigh, C_RED,   "Swing High");
   if(g_hasLow)  HLine(pfx + "LnLow",  g_swLow,  C_GREEN, "Swing Low");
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
//| AUTO SIGNAL (runs once per new bar)                              |
//+------------------------------------------------------------------+
void CheckSignal()
  {
   if(!g_hasHigh || !g_hasLow) { g_status = "Waiting for swings"; return; }
   if(Bars < SwingStrength * 2 + 5) return;

   if(CountOrders() >= MaxAutoTrades) { g_status = "Position open - managing"; return; }

   double spread = Ask - Bid;
   if(spread > MaxSpreadUSD) { g_status = "Spread too high: " + DoubleToString(spread, 2); return; }

   double c1 = Close[1], c2 = Close[2];
   int    sig = -1;
   double sl  = 0;

   if(EntryMode == ENTRY_BREAKOUT)
     {
      if(c1 > g_swHigh && c2 <= g_swHigh && g_swHighT != g_usedHighT)
        { sig = OP_BUY;  sl = g_swLow - SLBufferUSD; }
      else if(c1 < g_swLow && c2 >= g_swLow && g_swLowT != g_usedLowT)
        { sig = OP_SELL; sl = g_swHigh + SLBufferUSD; }
     }
   else
     {
      if(Low[1] <= g_swLow + ReversalZoneUSD && c1 > g_swLow && c1 > Open[1] && g_swLowT != g_usedLowT)
        { sig = OP_BUY;  sl = MathMin(Low[1], g_swLow) - SLBufferUSD; }
      else if(High[1] >= g_swHigh - ReversalZoneUSD && c1 < g_swHigh && c1 < Open[1] && g_swHighT != g_usedHighT)
        { sig = OP_SELL; sl = MathMax(High[1], g_swHigh) + SLBufferUSD; }
     }

   if(sig < 0) { g_status = "Auto ON - waiting for signal"; return; }

   if(UseTrendFilter)
     {
      double ema = iMA(Symbol(), TrendTimeframe, TrendEMAPeriod, 0, MODE_EMA, PRICE_CLOSE, 1);
      if(sig == OP_BUY  && c1 < ema) { g_status = "BUY signal blocked by trend";  return; }
      if(sig == OP_SELL && c1 > ema) { g_status = "SELL signal blocked by trend"; return; }
     }

   RefreshRates();
   double entry = (sig == OP_BUY) ? Ask : Bid;
   double dist  = (sig == OP_BUY) ? entry - sl : sl - entry;
   if(dist < MinSL_USD) dist = MinSL_USD;
   if(dist > MaxSL_USD) dist = MaxSL_USD;

   double slP = (sig == OP_BUY) ? entry - dist : entry + dist;
   double tpP = (sig == OP_BUY) ? entry + dist * RewardRisk : entry - dist * RewardRisk;

   if(OpenTrade(sig, CalcLot(dist), slP, tpP, "GSP auto"))
     {
      // each swing is traded once
      if(EntryMode == ENTRY_BREAKOUT) { if(sig == OP_BUY) g_usedHighT = g_swHighT; else g_usedLowT = g_swLowT; }
      else                            { if(sig == OP_BUY) g_usedLowT  = g_swLowT;  else g_usedHighT = g_swHighT; }
      g_status = (sig == OP_BUY ? "AUTO BUY opened" : "AUTO SELL opened");
     }
  }

//+------------------------------------------------------------------+
//| MANUAL ACTIONS                                                   |
//+------------------------------------------------------------------+
void ManualOpen(int type)
  {
   RefreshRates();
   double entry = (type == OP_BUY) ? Ask : Bid;
   double sl = 0, tp = 0;
   if(g_slUSD > 0) sl = (type == OP_BUY) ? entry - g_slUSD : entry + g_slUSD;
   if(g_tpUSD > 0) tp = (type == OP_BUY) ? entry + g_tpUSD : entry - g_tpUSD;
   double lot = CalcLot(g_slUSD);

   if(ConfirmActions && !IsTesting())
     {
      string q = StringFormat("%s %.2f lot %s\nSL: %s   TP: %s", (type == OP_BUY ? "BUY" : "SELL"), lot, Symbol(),
                              PriceStr(sl), PriceStr(tp));
      if(MessageBox(q, "GoldSwingPro", MB_YESNO | MB_ICONQUESTION) != IDYES) return;
      RefreshRates();
     }
   if(OpenTrade(type, lot, sl, tp, "GSP manual"))
      g_status = (type == OP_BUY ? "Manual BUY opened" : "Manual SELL opened");
  }

void ManualClose(int filter, string question)
  {
   if(ConfirmActions && !IsTesting() && MessageBox(question, "GoldSwingPro", MB_YESNO | MB_ICONQUESTION) != IDYES) return;
   int n = CloseOrders(filter);
   g_status = "Closed " + IntegerToString(n) + " trade(s)";
  }

//+------------------------------------------------------------------+
//| ORDER HELPERS                                                    |
//+------------------------------------------------------------------+
bool IsMine()
  {
   return (OrderSymbol() == Symbol() && OrderMagicNumber() == MagicNumber &&
           (OrderType() == OP_BUY || OrderType() == OP_SELL));
  }

int CountOrders()
  {
   int n = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
      if(OrderSelect(i, SELECT_BY_POS, MODE_TRADES) && IsMine()) n++;
   return n;
  }

bool OpenTrade(int type, double lot, double sl, double tp, string comment)
  {
   if(!IsTradeAllowed()) { g_status = "Trading not allowed (AutoTrading button?)"; return false; }
   lot = NormLot(lot);

   if(AccountFreeMarginCheck(Symbol(), type, lot) <= 0 || GetLastError() == 134)
     { g_status = "Not enough margin for " + DoubleToString(lot, 2) + " lot"; return false; }

   double minDist = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;

   for(int attempt = 0; attempt < 3; attempt++)
     {
      RefreshRates();
      double price = (type == OP_BUY) ? Ask : Bid;
      double ref   = (type == OP_BUY) ? Bid : Ask;   // side the stops are checked against
      double s = sl, t = tp;
      if(type == OP_BUY)
        {
         if(s > 0 && ref - s < minDist) s = ref - minDist;
         if(t > 0 && t - ref < minDist) t = ref + minDist;
        }
      else
        {
         if(s > 0 && s - ref < minDist) s = ref + minDist;
         if(t > 0 && ref - t < minDist) t = ref - minDist;
        }
      if(s > 0) s = NormalizeDouble(s, Digits);
      if(t > 0) t = NormalizeDouble(t, Digits);

      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NormalizeDouble(price, Digits), Slippage, s, t,
                             comment, MagicNumber, 0, (type == OP_BUY ? clrDodgerBlue : clrOrangeRed));
      if(ticket > 0) return true;

      int err = GetLastError();
      g_status = "OrderSend error " + IntegerToString(err);
      Print("GoldSwingPro: OrderSend failed, error ", err, " lot ", lot, " sl ", s, " tp ", t);
      // retry only on price / busy errors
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
      RefreshRates();
      double price = (OrderType() == OP_BUY) ? MarketInfo(OrderSymbol(), MODE_BID)
                                             : MarketInfo(OrderSymbol(), MODE_ASK);
      ResetLastError();
      if(OrderClose(ticket, OrderLots(), NormalizeDouble(price, Digits), Slippage, clrWhite)) return true;
      int err = GetLastError();
      g_status = "Close error " + IntegerToString(err) + " #" + IntegerToString(ticket);
      Print("GoldSwingPro: OrderClose failed, ticket ", ticket, " error ", err);
      Sleep(300);
     }
   return false;
  }

// filter: 0 all, 1 buys, 2 sells, 3 in profit, 4 in loss
int CloseOrders(int filter)
  {
   int closed = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      double p = OrderProfit() + OrderSwap() + OrderCommission();
      if(filter == 1 && OrderType() != OP_BUY)  continue;
      if(filter == 2 && OrderType() != OP_SELL) continue;
      if(filter == 3 && p <= 0) continue;
      if(filter == 4 && p >= 0) continue;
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

// account-currency value of a $1 price move for 1.00 lot
double MoneyPerLot(double priceDist)
  {
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   double tv = MarketInfo(Symbol(), MODE_TICKVALUE);
   if(ts <= 0 || tv <= 0) return 0;
   return priceDist / ts * tv;
  }

double CalcLot(double slDist)
  {
   if(g_useRisk && slDist > 0)
     {
      double perLot = MoneyPerLot(slDist);
      if(perLot > 0) return NormLot(AccountBalance() * RiskPercent / 100.0 / perLot);
     }
   return NormLot(g_lot);
  }

//+------------------------------------------------------------------+
//| BREAK-EVEN + TRAILING (SL only moves in the profit direction)    |
//+------------------------------------------------------------------+
void ManageTrades()
  {
   if(!UseBreakEven && !UseTrailing) return;
   double minDist = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;

   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      double op = OrderOpenPrice(), curSL = OrderStopLoss(), newSL = 0;

      if(OrderType() == OP_BUY)
        {
         double gain = Bid - op;
         if(UseBreakEven && gain >= BE_TriggerUSD) newSL = op + BE_LockUSD;
         if(UseTrailing  && gain >= TrailStartUSD) newSL = MathMax(newSL, Bid - TrailDistUSD);
         if(newSL <= 0) continue;
         newSL = NormalizeDouble(newSL, Digits);
         if(Bid - newSL < minDist) continue;
         if(curSL > 0 && newSL < curSL + TrailStepUSD) continue;
         if(!OrderModify(OrderTicket(), op, newSL, OrderTakeProfit(), 0, clrAqua))
            Print("GoldSwingPro: SL modify failed, error ", GetLastError());
        }
      else
        {
         double gain = op - Ask;
         if(UseBreakEven && gain >= BE_TriggerUSD) newSL = op - BE_LockUSD;
         if(UseTrailing  && gain >= TrailStartUSD)
           {
            double tr = Ask + TrailDistUSD;
            newSL = (newSL > 0) ? MathMin(newSL, tr) : tr;
           }
         if(newSL <= 0) continue;
         newSL = NormalizeDouble(newSL, Digits);
         if(newSL - Ask < minDist) continue;
         if(curSL > 0 && newSL > curSL - TrailStepUSD) continue;
         if(!OrderModify(OrderTicket(), op, newSL, OrderTakeProfit(), 0, clrAqua))
            Print("GoldSwingPro: SL modify failed, error ", GetLastError());
        }
     }
  }

//+------------------------------------------------------------------+
//| LIVE STATE                                                       |
//+------------------------------------------------------------------+
void CalcState()
  {
   g_buys = 0; g_sells = 0; g_lotsB = 0; g_lotsS = 0; g_pnl = 0;
   for(int r = 0; r < MAX_ROWS; r++) g_rowTicket[r] = -1;
   int row = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      if(OrderType() == OP_BUY) { g_buys++;  g_lotsB += OrderLots(); }
      else                      { g_sells++; g_lotsS += OrderLots(); }
      g_pnl += OrderProfit() + OrderSwap() + OrderCommission();
      if(row < MAX_ROWS) g_rowTicket[row++] = OrderTicket();
     }
  }

//+------------------------------------------------------------------+
//| DASHBOARD                                                        |
//+------------------------------------------------------------------+
string PriceStr(double p) { return (p > 0) ? DoubleToString(p, Digits) : "-"; }

string MoneyStr(double v)
  {
   return (v >= 0 ? "+" : "-") + DoubleToString(MathAbs(v), 2);
  }

void BuildPanel()
  {
   ObjectsDeleteAll(0, pfx + "P_");
   int x = PanelX, y = PanelY, w = PANEL_W;

   // total height: header 30 + account 50 + strategy 86 + order 168 + close 54 + positions
   int hPos   = 58 + MAX_ROWS * 17;
   int hTotal = 30 + 50 + 86 + 168 + 54 + hPos + 6;
   Rect(pfx + "P_Bg", x, y, w, hTotal, C_BG, C_BORDER);

   //--- header
   Rect(pfx + "P_Hd", x, y, w, 30, C_HEADER, C_BORDER);
   Lbl(pfx + "P_Title", "GOLD SWING PRO", x + 10, y + 7, C_GOLD, 11, "Arial Bold");
   Lbl(pfx + "P_Sym", Symbol() + "  " + TFName(), x + 235, y + 9, C_DIM, 9, "Arial");
   y += 30;

   //--- account
   Lbl(pfx + "P_LBal", "Balance",  x + 10,  y + 8,  C_DIM, 8, "Arial");
   Lbl(pfx + "P_VBal", "",         x + 70,  y + 8,  C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LEq",  "Equity",   x + 185, y + 8,  C_DIM, 8, "Arial");
   Lbl(pfx + "P_VEq",  "",         x + 245, y + 8,  C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LPnl", "Floating", x + 10,  y + 28, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VPnl", "",         x + 70,  y + 28, C_TEXT, 9, "Arial Bold");
   Lbl(pfx + "P_LSpr", "Spread",   x + 185, y + 28, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VSpr", "",         x + 245, y + 28, C_TEXT, 9, "Arial Bold");
   y += 50;

   //--- strategy
   Rect(pfx + "P_SecS", x + 6, y, w - 12, 82, C_SECTION, C_BORDER);
   Btn(pfx + "BtnAuto", "AUTO: OFF", x + 14, y + 8, 110, 22, C_BTN, clrWhite, 9);
   Lbl(pfx + "P_Mode", (EntryMode == ENTRY_BREAKOUT ? "Mode: Breakout" : "Mode: Reversal"),
       x + 136, y + 12, C_DIM, 8, "Arial");
   Lbl(pfx + "P_LSH", "Swing High", x + 14,  y + 38, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VSH", "",           x + 84,  y + 38, C_RED, 9, "Arial Bold");
   Lbl(pfx + "P_LSL", "Swing Low",  x + 185, y + 38, C_DIM, 8, "Arial");
   Lbl(pfx + "P_VSL", "",           x + 250, y + 38, C_GREEN, 9, "Arial Bold");
   Lbl(pfx + "P_Stat", "",          x + 14,  y + 60, C_GOLD, 8, "Arial");
   y += 86;

   //--- order ticket
   Rect(pfx + "P_SecO", x + 6, y, w - 12, 164, C_SECTION, C_BORDER);
   Lbl(pfx + "P_LLot", "Lot", x + 14, y + 12, C_DIM, 8, "Arial");
   Btn(pfx + "BtnLotM", "-", x + 44, y + 8, 22, 22, C_BTN, clrWhite, 10);
   Edt(pfx + "EdLot", "", x + 68, y + 8, 62, 22);
   Btn(pfx + "BtnLotP", "+", x + 132, y + 8, 22, 22, C_BTN, clrWhite, 10);
   Btn(pfx + "BtnRisk", "RISK %: OFF", x + 200, y + 8, 138, 22, C_BTN, clrWhite, 8);

   Lbl(pfx + "P_LSLd", "SL $", x + 14, y + 40, C_DIM, 8, "Arial");
   Edt(pfx + "EdSL", "", x + 44, y + 36, 86, 22);
   Lbl(pfx + "P_LTPd", "TP $", x + 200, y + 40, C_DIM, 8, "Arial");
   Edt(pfx + "EdTP", "", x + 232, y + 36, 106, 22);

   Lbl(pfx + "P_PvBuy",  "", x + 14, y + 66, C_GREEN, 8, "Consolas");
   Lbl(pfx + "P_PvSell", "", x + 14, y + 82, C_RED,   8, "Consolas");
   Lbl(pfx + "P_PvRisk", "", x + 14, y + 98, C_TEXT,  8, "Consolas");

   Btn(pfx + "BtnBuy",  "BUY",  x + 14,  y + 120, 158, 34, C_GREEN, clrWhite, 12);
   Btn(pfx + "BtnSell", "SELL", x + 180, y + 120, 158, 34, C_RED,   clrWhite, 12);
   y += 168;

   //--- close buttons
   Rect(pfx + "P_SecC", x + 6, y, w - 12, 50, C_SECTION, C_BORDER);
   Lbl(pfx + "P_LCl", "CLOSE", x + 14, y + 5, C_DIM, 7, "Arial Bold");
   Btn(pfx + "BtnCAll",  "ALL",    x + 14,  y + 20, 60, 22, C_BLUE, clrWhite, 8);
   Btn(pfx + "BtnCBuy",  "BUYS",   x + 80,  y + 20, 60, 22, C_BTN,  clrWhite, 8);
   Btn(pfx + "BtnCSell", "SELLS",  x + 146, y + 20, 60, 22, C_BTN,  clrWhite, 8);
   Btn(pfx + "BtnCWin",  "PROFIT", x + 212, y + 20, 60, 22, C_BTN,  C_GREEN,  8);
   Btn(pfx + "BtnCLoss", "LOSS",   x + 278, y + 20, 60, 22, C_BTN,  C_RED,    8);
   y += 54;

   //--- positions
   Rect(pfx + "P_SecP", x + 6, y, w - 12, hPos, C_SECTION, C_BORDER);
   Lbl(pfx + "P_Sum", "", x + 14, y + 7, C_TEXT, 8, "Arial Bold");
   Lbl(pfx + "P_Th", TableHeader(), x + 14, y + 28, C_DIM, 8, "Consolas");
   for(int i = 0; i < MAX_ROWS; i++)
     {
      int ry = y + 46 + i * 17;
      Lbl(pfx + "P_Row" + IntegerToString(i), "", x + 14, ry, C_TEXT, 8, "Consolas");
      Btn(pfx + "RowX" + IntegerToString(i), "x", x + w - 30, ry - 1, 16, 15, C_RED, clrWhite, 7);
     }

   SyncEdits();
   ChartRedraw();
  }

void SyncEdits()
  {
   ObjectSetString(0, pfx + "EdLot", OBJPROP_TEXT, DoubleToString(g_lot, 2));
   ObjectSetString(0, pfx + "EdSL",  OBJPROP_TEXT, DoubleToString(g_slUSD, 2));
   ObjectSetString(0, pfx + "EdTP",  OBJPROP_TEXT, DoubleToString(g_tpUSD, 2));
  }

void RefreshPanel()
  {
   RefreshRates();
   //--- account
   SetTxt(pfx + "P_VBal", DoubleToString(AccountBalance(), 2), C_TEXT);
   SetTxt(pfx + "P_VEq",  DoubleToString(AccountEquity(), 2),  C_TEXT);
   SetTxt(pfx + "P_VPnl", MoneyStr(g_pnl), (g_pnl >= 0 ? C_GREEN : C_RED));
   double spread = Ask - Bid;
   SetTxt(pfx + "P_VSpr", DoubleToString(spread, 2) + " $", (spread > MaxSpreadUSD ? C_RED : C_TEXT));

   //--- strategy
   ObjectSetString(0, pfx + "BtnAuto", OBJPROP_TEXT, g_auto ? "AUTO: ON" : "AUTO: OFF");
   ObjectSetInteger(0, pfx + "BtnAuto", OBJPROP_BGCOLOR, g_auto ? C_GREEN : C_BTN);
   SetTxt(pfx + "P_VSH", g_hasHigh ? PriceStr(g_swHigh) : "-", C_RED);
   SetTxt(pfx + "P_VSL", g_hasLow  ? PriceStr(g_swLow)  : "-", C_GREEN);
   SetTxt(pfx + "P_Stat", g_status, C_GOLD);

   //--- order preview: what the BUY / SELL buttons will send right now
   ObjectSetString(0, pfx + "BtnRisk", OBJPROP_TEXT,
                   g_useRisk ? "RISK " + DoubleToString(RiskPercent, 1) + "%: ON" : "RISK %: OFF");
   ObjectSetInteger(0, pfx + "BtnRisk", OBJPROP_BGCOLOR, g_useRisk ? C_BLUE : C_BTN);

   double lot = CalcLot(g_slUSD);
   double bSL = (g_slUSD > 0) ? Ask - g_slUSD : 0, bTP = (g_tpUSD > 0) ? Ask + g_tpUSD : 0;
   double sSL = (g_slUSD > 0) ? Bid + g_slUSD : 0, sTP = (g_tpUSD > 0) ? Bid - g_tpUSD : 0;
   SetTxt(pfx + "P_PvBuy",  StringFormat("BUY  @ %s  SL %s  TP %s", PriceStr(Ask), PriceStr(bSL), PriceStr(bTP)), C_GREEN);
   SetTxt(pfx + "P_PvSell", StringFormat("SELL @ %s  SL %s  TP %s", PriceStr(Bid), PriceStr(sSL), PriceStr(sTP)), C_RED);
   string riskTxt = (g_slUSD > 0) ? DoubleToString(MoneyPerLot(g_slUSD) * lot, 2) : "no SL";
   string rewTxt  = (g_tpUSD > 0) ? DoubleToString(MoneyPerLot(g_tpUSD) * lot, 2) : "no TP";
   SetTxt(pfx + "P_PvRisk", StringFormat("Lot %.2f  Risk %s  Reward %s", lot, riskTxt, rewTxt), C_TEXT);

   //--- positions
   SetTxt(pfx + "P_Sum", StringFormat("POSITIONS   Buy %d (%.2f)   Sell %d (%.2f)   P/L %s",
                                      g_buys, g_lotsB, g_sells, g_lotsS, MoneyStr(g_pnl)),
          (g_pnl >= 0 ? C_TEXT : C_RED));
   for(int i = 0; i < MAX_ROWS; i++)
     {
      string rn = pfx + "P_Row" + IntegerToString(i);
      string xn = pfx + "RowX" + IntegerToString(i);
      if(g_rowTicket[i] > 0 && OrderSelect(g_rowTicket[i], SELECT_BY_TICKET, MODE_TRADES))
        {
         double p = OrderProfit() + OrderSwap() + OrderCommission();
         string t = StringFormat("%-4s %5.2f %8s %8s %8s %9s",
                                 (OrderType() == OP_BUY ? "BUY" : "SELL"), OrderLots(),
                                 PriceStr(OrderOpenPrice()), PriceStr(OrderStopLoss()),
                                 PriceStr(OrderTakeProfit()), MoneyStr(p));
         SetTxt(rn, t, (p >= 0 ? C_GREEN : C_RED));
         ObjectSetInteger(0, xn, OBJPROP_TIMEFRAMES, OBJ_ALL_PERIODS);
        }
      else
        {
         SetTxt(rn, (i == 0 && g_buys + g_sells == 0) ? "No open trades" : " ", C_DIM);
         ObjectSetInteger(0, xn, OBJPROP_TIMEFRAMES, OBJ_NO_PERIODS);
        }
     }
   int extra = g_buys + g_sells - MAX_ROWS;
   if(extra > 0)
      SetTxt(pfx + "P_Th", TableHeader() + " +" + IntegerToString(extra), C_DIM);
   else
      SetTxt(pfx + "P_Th", TableHeader(), C_DIM);
   ChartRedraw();
  }

string TableHeader()
  {
   return StringFormat("%-4s %5s %8s %8s %8s %9s", "Type", "Lot", "Open", "SL", "TP", "P/L");
  }

string TFName()
  {
   switch(Period())
     {
      case PERIOD_M1:  return "M1";
      case PERIOD_M5:  return "M5";
      case PERIOD_M15: return "M15";
      case PERIOD_M30: return "M30";
      case PERIOD_H1:  return "H1";
      case PERIOD_H4:  return "H4";
      case PERIOD_D1:  return "D1";
      case PERIOD_W1:  return "W1";
      case PERIOD_MN1: return "MN";
     }
   return "";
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
