//+------------------------------------------------------------------+
//|                                        GBP_Trend_Signal_EA.mq4   |
//|  Trend + breakout-level signal EA for GBPUSD (MetaTrader 4)      |
//|                                                                  |
//|  Signal : a volatility stop line (ATR based) follows the price.  |
//|           When a candle CLOSES beyond the line the trend flips   |
//|           and a signal is given on that closed candle.           |
//|  Stop   : the stop line of the new trend (the opposite level).   |
//|  Targets: TP1 = stop distance x multiplier, TP2 = twice TP1.     |
//|  Exit   : 1) all at TP1   2) half at TP1, half at TP2            |
//|           3) only on the opposite signal                         |
//|  Own signal logic - it does not need any external indicator.     |
//+------------------------------------------------------------------+
#property copyright "GBP Trend Signal EA"
#property version   "1.00"
#property strict
#property description "GBPUSD trend / breakout-level signals with TP1, TP2 and a control panel."

enum ENUM_TP_STRATEGY
  {
   TPS_TP1     = 0,  // 1: close everything at TP1
   TPS_SPLIT   = 1,  // 2: half at TP1, half at TP2
   TPS_REVERSE = 2   // 3: close only on the opposite signal
  };

input string           _s1 = "===== SIGNAL =====";
input ENUM_TIMEFRAMES  SignalTimeframe     = PERIOD_CURRENT; // Signal timeframe
input double           Sensitivity         = 3.0;            // Line distance in ATRs (1.5-5 entries, 5-14 trend)
input int              ATRPeriod           = 14;             // ATR period
input double           TargetMultiplier    = 1.0;            // TP1 = stop distance x this, TP2 = double
input ENUM_TP_STRATEGY TPStrategy          = TPS_SPLIT;      // Take-profit strategy
input bool             CloseOnOpposite     = true;           // Close positions on the opposite signal
input bool             TrailStopLine       = true;           // Stop loss follows the stop line
input int              LookbackBars        = 500;            // Candles used to build the line

input string           _s2 = "===== MONEY =====";
input int              MagicNumber         = 481201;         // Magic number
input bool             UseRiskLot          = false;          // Lot from risk % (false = fixed lot)
input double           FixedLot            = 0.01;           // Fixed lot of a signal
input double           RiskPercent         = 1.0;            // Risk % of balance per signal
input double           MaximumLot          = 1.0;            // Maximum lot
input int              MaxSpreadPoints     = 30;             // Max spread in points (0 = off)
input int              Slippage            = 10;             // Slippage (points)
input int              MaxRetries          = 3;              // Retry attempts per request

input string           _s3 = "===== CONTROL PANEL =====";
input bool             ShowPanel           = true;           // Show the panel
input int              PanelX              = 10;             // Panel X
input int              PanelY              = 22;             // Panel Y
input int              PanelStartHour      = 0;              // Start hour, server time (0 and 0 = all day)
input int              PanelEndHour        = 0;              // End hour
input int              PanelTPPoints       = 0;              // TP in points (0 = signal targets)
input int              PanelSLPoints       = 0;              // SL in points (0 = stop line)
input double           PanelLot            = 0.01;           // Lot of Open Buy / Open Sell
input bool             DrawSignals         = true;           // Draw signal arrows and the stop line

#define SD_BUY   0
#define SD_SELL  1
#define CP_W      246
#define CP_BG     C'222,222,222'
#define CP_BLUE   C'0,0,255'
#define CP_RED    C'255,0,0'
#define CP_GREEN  C'0,128,0'
#define CP_PURPLE C'153,50,204'
#define CP_GREY   C'150,150,150'
#define CP_ORANGE C'255,140,0'

string   pfx = "GTS_";

//--- signal state (closed candles only)
bool     g_ready  = false;
int      g_tr1    = 0;        // trend on the last closed candle: 1 up, -1 down
int      g_tr2    = 0;        // trend one candle earlier
double   g_stop1  = 0;        // stop line on the last closed candle
double   g_atr1   = 0;
datetime g_barTime    = 0;    // last processed candle
datetime g_signalDone = 0;    // candle time of the last signal that was acted on

//--- panel state
bool     g_allow[2];
bool     g_pause[2];
int      g_pStartH = 0, g_pEndH = 0, g_pTP = 0, g_pSL = 0;
double   g_pLot = 0.01;
string   g_status = "Starting";
string   g_lastError = "";

//--- positions (rebuilt every tick)
int      g_cnt[2];
double   g_pnl[2];

//+------------------------------------------------------------------+
//| HELPERS                                                          |
//+------------------------------------------------------------------+
int      TF() { return (SignalTimeframe == PERIOD_CURRENT) ? Period() : (int)SignalTimeframe; }
string   GV(string n) { return "GTS_" + IntegerToString(AccountNumber()) + "_" + Symbol() + "_" + IntegerToString(MagicNumber) + "_" + n; }
bool     IsMine() { return (OrderSymbol() == Symbol() && OrderMagicNumber() == MagicNumber); }
double   StopLvl() { return MarketInfo(Symbol(), MODE_STOPLEVEL) * Point; }

double NP(double price)
  {
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(ts <= 0) ts = Point;
   return NormalizeDouble(MathRound(price / ts) * ts, Digits);
  }

double NormLot(double lot)
  {
   double minLot = MarketInfo(Symbol(), MODE_MINLOT);
   double maxLot = MarketInfo(Symbol(), MODE_MAXLOT);
   double step   = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(step <= 0)   step = 0.01;
   if(minLot <= 0) minLot = 0.01;
   if(maxLot <= 0) maxLot = 100;
   if(MaximumLot > 0 && lot > MaximumLot) lot = MaximumLot;
   lot = MathFloor(lot / step + 0.0000001) * step;
   if(lot < minLot) lot = minLot;
   if(lot > maxLot) lot = maxLot;
   return NormalizeDouble(lot, 2);
  }

bool Retryable(int e)
  {
   return (e == 4 || e == 6 || e == 128 || e == 129 || e == 135 || e == 136 || e == 137 || e == 138 || e == 146);
  }

void LogError(string what, int e)
  {
   g_lastError = TimeToString(TimeCurrent(), TIME_MINUTES) + " " + what + ": error " + IntegerToString(e);
   Print("GBP Trend Signal EA | ", what, " failed, error ", e);
  }

bool TradeReady()
  {
   if(!IsTradeAllowed() && !IsTradeContextBusy()) return false;
   int waited = 0;
   while(IsTradeContextBusy() && waited < 2000) { Sleep(50); waited += 50; }
   if(IsTradeContextBusy()) return false;
   RefreshRates();
   return true;
  }

bool SpreadOK() { return (MaxSpreadPoints <= 0 || (Ask - Bid) <= MaxSpreadPoints * Point + Point * 0.5); }

bool InHours()
  {
   if(g_pStartH == g_pEndH) return true;
   int h = TimeHour(TimeCurrent());
   if(g_pStartH < g_pEndH) return (h >= g_pStartH && h < g_pEndH);
   return (h >= g_pStartH || h < g_pEndH);
  }

//+------------------------------------------------------------------+
//| SIGNAL: volatility stop line on closed candles                   |
//+------------------------------------------------------------------+
void DrawArrow(datetime t, double price, bool up)
  {
   string n = pfx + "A" + IntegerToString((long)t);
   if(ObjectFind(0, n) >= 0) return;
   ObjectCreate(0, n, OBJ_ARROW, 0, t, price);
   ObjectSetInteger(0, n, OBJPROP_ARROWCODE, up ? 233 : 234);
   ObjectSetInteger(0, n, OBJPROP_COLOR, up ? clrDodgerBlue : clrOrangeRed);
   ObjectSetInteger(0, n, OBJPROP_WIDTH, 2);
   ObjectSetInteger(0, n, OBJPROP_ANCHOR, up ? ANCHOR_TOP : ANCHOR_BOTTOM);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
  }

void CalcSignal()
  {
   int tf = TF();
   int n  = MathMin(LookbackBars, iBars(Symbol(), tf) - ATRPeriod - 2);
   g_ready = false;
   if(n < 20) return;
   bool   draw = (DrawSignals && tf == Period());
   int    tr = 0, prev = 0;
   double stop = 0;
   for(int i = n; i >= 1; i--)
     {
      double c = iClose(Symbol(), tf, i);
      double a = iATR(Symbol(), tf, ATRPeriod, i);
      if(a <= 0 || c <= 0) continue;
      prev = tr;
      if(tr == 0) { tr = 1; stop = c - Sensitivity * a; }
      else if(tr == 1)
        {
         if(c < stop) { tr = -1; stop = c + Sensitivity * a; }
         else         stop = MathMax(stop, c - Sensitivity * a);
        }
      else
        {
         if(c > stop) { tr = 1; stop = c - Sensitivity * a; }
         else         stop = MathMin(stop, c + Sensitivity * a);
        }
      if(draw && prev != 0 && tr != prev && i < n - 20)
         DrawArrow(iTime(Symbol(), tf, i), (tr == 1 ? iLow(Symbol(), tf, i) : iHigh(Symbol(), tf, i)), tr == 1);
      if(i == 2) g_tr2 = tr;
      if(i == 1) { g_tr1 = tr; g_stop1 = stop; g_atr1 = a; }
     }
   g_ready = (g_tr1 != 0 && g_tr2 != 0 && g_atr1 > 0);

   if(draw && g_ready)
     {
      string ln = pfx + "StopLine";
      if(ObjectFind(0, ln) < 0)
        {
         ObjectCreate(0, ln, OBJ_HLINE, 0, 0, g_stop1);
         ObjectSetInteger(0, ln, OBJPROP_STYLE, STYLE_DOT);
         ObjectSetInteger(0, ln, OBJPROP_SELECTABLE, false);
         ObjectSetInteger(0, ln, OBJPROP_HIDDEN, true);
        }
      ObjectSetDouble(0, ln, OBJPROP_PRICE, g_stop1);
      ObjectSetInteger(0, ln, OBJPROP_COLOR, (g_tr1 == 1 ? clrDodgerBlue : clrOrangeRed));
     }
  }

//+------------------------------------------------------------------+
//| TRADE REQUESTS                                                   |
//+------------------------------------------------------------------+
int SendMarket(int type, double lot, double slDist, double tpDist, string comment)
  {
   bool buy = (type == OP_BUY);
   lot = NormLot(lot);
   ResetLastError();
   if(AccountFreeMarginCheck(Symbol(), type, lot) <= 0 || GetLastError() == 134)
     {
      g_lastError = "not enough margin for " + DoubleToString(lot, 2);
      return -1;
     }
   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!TradeReady()) { g_lastError = "trading not allowed / context busy"; break; }
      double minD = StopLvl() + (Ask - Bid) + Point;
      double sl = 0, tp = 0;
      if(slDist > 0) sl = NP(buy ? Bid - MathMax(slDist, minD) : Ask + MathMax(slDist, minD));
      if(tpDist > 0) tp = NP(buy ? Ask + MathMax(tpDist, minD) : Bid - MathMax(tpDist, minD));
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NP(buy ? Ask : Bid), Slippage, sl, tp, comment, MagicNumber, 0,
                             (buy ? clrDodgerBlue : clrOrangeRed));
      if(ticket > 0) return ticket;
      int err = GetLastError();
      LogError((buy ? "Buy" : "Sell") + " send", err);
      if(!Retryable(err)) break;
      Sleep(300);
     }
   return -1;
  }

bool ClosePosition(int ticket)
  {
   for(int attempt = 0; attempt < MathMax(1, MaxRetries) + 2; attempt++)
     {
      if(!OrderSelect(ticket, SELECT_BY_TICKET)) return false;
      if(OrderCloseTime() != 0) return true;
      if(!TradeReady()) { Sleep(300); continue; }
      ResetLastError();
      if(OrderClose(ticket, OrderLots(), NP(OrderType() == OP_BUY ? Bid : Ask), Slippage, clrWhite)) return true;
      int err = GetLastError();
      LogError("Close #" + IntegerToString(ticket), err);
      if(!Retryable(err)) break;
      Sleep(300);
     }
   return false;
  }

void CloseSide(int side)
  {
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      if(OrderType() != side) continue;
      ClosePosition(OrderTicket());
     }
  }

void Scan()
  {
   g_cnt[0] = 0; g_cnt[1] = 0; g_pnl[0] = 0; g_pnl[1] = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      g_cnt[t]++;
      g_pnl[t] += OrderProfit() + OrderSwap() + OrderCommission();
     }
  }

//+------------------------------------------------------------------+
//| ENTRIES                                                          |
//+------------------------------------------------------------------+
// distance from the market to the stop line (or the panel SL)
double SignalSLDist(bool buy)
  {
   if(g_pSL > 0) return g_pSL * Point;
   double d = buy ? Bid - g_stop1 : g_stop1 - Ask;
   double minD = MathMax(0.5 * g_atr1, StopLvl() + (Ask - Bid) + Point);
   return MathMax(d, minD);
  }

void OpenSignal(int side)
  {
   bool   buy    = (side == SD_BUY);
   int    type   = buy ? OP_BUY : OP_SELL;
   double slDist = SignalSLDist(buy);
   double lot    = FixedLot;
   if(UseRiskLot)
     {
      double ts = MarketInfo(Symbol(), MODE_TICKSIZE), tv = MarketInfo(Symbol(), MODE_TICKVALUE);
      if(ts > 0 && tv > 0 && slDist > 0) lot = AccountBalance() * RiskPercent / 100.0 / (slDist / ts * tv);
     }
   lot = NormLot(lot);
   double tp1 = slDist * TargetMultiplier;

   if(g_pTP > 0) { SendMarket(type, lot, slDist, g_pTP * Point, "GTS signal"); return; }
   if(TPStrategy == TPS_REVERSE) { SendMarket(type, lot, slDist, 0, "GTS signal"); return; }
   if(TPStrategy == TPS_TP1)     { SendMarket(type, lot, slDist, tp1, "GTS signal"); return; }

   // split: two orders, half to TP1 and half to TP2 (one order if the lot cannot be halved)
   double minLot = MarketInfo(Symbol(), MODE_MINLOT);
   double half   = NormLot(lot / 2.0);
   if(lot / 2.0 < minLot - 0.0000001) { SendMarket(type, lot, slDist, tp1, "GTS signal"); return; }
   SendMarket(type, half, slDist, tp1, "GTS T1");
   SendMarket(type, NormLot(lot - half), slDist, 2.0 * tp1, "GTS T2");
  }

bool EntryAllowed(int side)
  {
   return (g_allow[side] && !g_pause[side] && InHours() && SpreadOK() && g_cnt[side] == 0);
  }

// called once per new candle of the signal timeframe
void OnNewBar()
  {
   CalcSignal();
   if(!g_ready) { g_status = "Waiting for history"; return; }
   if(g_tr1 == g_tr2) return;                       // no new signal on the closed candle
   datetime sigTime = iTime(Symbol(), TF(), 1);
   if(sigTime == g_signalDone) return;              // already handled (e.g. after a restart)
   g_signalDone = sigTime;
   if(!IsTesting()) GlobalVariableSet(GV("sig"), (double)g_signalDone);

   int side = (g_tr1 == 1) ? SD_BUY : SD_SELL;
   Print("GBP Trend Signal EA | ", (side == SD_BUY ? "BUY" : "SELL"), " signal, stop line ", DoubleToString(g_stop1, Digits));
   if(CloseOnOpposite) { CloseSide(1 - side); Scan(); }
   if(EntryAllowed(side)) OpenSignal(side);
  }

//+------------------------------------------------------------------+
//| POSITION MANAGEMENT                                              |
//+------------------------------------------------------------------+
void ManagePositions()
  {
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      bool   buy = (t == OP_BUY);
      double op = OrderOpenPrice(), sl = OrderStopLoss(), tp = OrderTakeProfit();
      double mkt = buy ? Bid : Ask;
      double cand = 0;

      // second half of a split position: stop to the entry once TP1 distance is reached
      if(OrderComment() == "GTS T2" && tp > 0)
        {
         double half = MathAbs(tp - op) / 2.0;
         if((buy ? mkt - op : op - mkt) >= half) cand = op;
        }
      // stop loss follows the stop line while the trend agrees with the position
      if(TrailStopLine && g_pSL == 0 && g_ready && ((buy && g_tr1 == 1) || (!buy && g_tr1 == -1)))
        {
         if(cand == 0) cand = g_stop1;
         else          cand = buy ? MathMax(cand, g_stop1) : MathMin(cand, g_stop1);
        }
      if(cand == 0) continue;
      cand = NP(cand);
      if(sl != 0 && (buy ? cand <= sl + Point * 0.5 : cand >= sl - Point * 0.5)) continue;   // never backward
      if((buy ? mkt - cand : cand - mkt) < StopLvl() + Point) continue;                      // too close
      if(!TradeReady()) return;
      ResetLastError();
      if(!OrderModify(OrderTicket(), op, cand, tp, 0, clrAqua))
        {
         int err = GetLastError();
         if(err != 1) LogError("SL update #" + IntegerToString(OrderTicket()), err);
        }
     }
  }

//+------------------------------------------------------------------+
//| PERSISTENCE                                                      |
//+------------------------------------------------------------------+
void SaveVal(string name, double value, double inputValue)
  {
   GlobalVariableSet(GV(name), value);
   GlobalVariableSet(GV(name + "_in"), inputValue);
  }

double LoadVal(string name, double inputValue)
  {
   if(IsTesting() || !GlobalVariableCheck(GV(name)) || !GlobalVariableCheck(GV(name + "_in"))) return inputValue;
   if(MathAbs(GlobalVariableGet(GV(name + "_in")) - inputValue) > 0.0000001) return inputValue;
   return GlobalVariableGet(GV(name));
  }

void SaveState()
  {
   if(IsTesting()) return;
   SaveVal("allowB", g_allow[0] ? 1 : 0, 1);
   SaveVal("allowS", g_allow[1] ? 1 : 0, 1);
   SaveVal("pauseB", g_pause[0] ? 1 : 0, 0);
   SaveVal("pauseS", g_pause[1] ? 1 : 0, 0);
   SaveVal("pSH",  g_pStartH, PanelStartHour);
   SaveVal("pEH",  g_pEndH,   PanelEndHour);
   SaveVal("pTP",  g_pTP,     PanelTPPoints);
   SaveVal("pSL",  g_pSL,     PanelSLPoints);
   SaveVal("pLot", g_pLot,    PanelLot);
  }

void LoadState()
  {
   g_allow[0] = (LoadVal("allowB", 1) > 0.5);
   g_allow[1] = (LoadVal("allowS", 1) > 0.5);
   g_pause[0] = (LoadVal("pauseB", 0) > 0.5);
   g_pause[1] = (LoadVal("pauseS", 0) > 0.5);
   g_pStartH  = (int)LoadVal("pSH", PanelStartHour);
   g_pEndH    = (int)LoadVal("pEH", PanelEndHour);
   g_pTP      = (int)LoadVal("pTP", PanelTPPoints);
   g_pSL      = (int)LoadVal("pSL", PanelSLPoints);
   g_pLot     = LoadVal("pLot", PanelLot);
   if(!IsTesting() && GlobalVariableCheck(GV("sig"))) g_signalDone = (datetime)(long)GlobalVariableGet(GV("sig"));
  }

//+------------------------------------------------------------------+
//| EVENTS                                                           |
//+------------------------------------------------------------------+
int OnInit()
  {
   LoadState();
   if(StringFind(Symbol(), "GBPUSD") < 0)
      Print("GBP Trend Signal EA | note: tuned for GBPUSD, current symbol is ", Symbol());
   CalcSignal();
   g_barTime = iTime(Symbol(), TF(), 0);
   Scan();
   if(ShowPanel) { BuildPanel(); RefreshPanel(); }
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
   Scan();
   datetime bt = iTime(Symbol(), TF(), 0);
   if(bt != g_barTime)
     {
      g_barTime = bt;
      OnNewBar();
      Scan();
     }
   ManagePositions();

   if(!g_ready)                                              g_status = "Waiting for history";
   else if(!IsTesting() && !IsTradeAllowed() && !IsTradeContextBusy()) g_status = "AutoTrading is OFF";
   else if(!InHours())                                       g_status = "Outside trading hours";
   else if(!SpreadOK())                                      g_status = "Spread too high";
   else g_status = StringFormat("Trend %s, stop line %s", (g_tr1 == 1 ? "UP" : "DOWN"), DoubleToString(g_stop1, Digits));
   if(ShowPanel) RefreshPanel();
  }

void OnTimer()
  {
   if(!ShowPanel) return;
   Scan();
   RefreshPanel();
  }

void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
  {
   if(StringFind(sparam, pfx) != 0) return;
   if(id == CHARTEVENT_OBJECT_ENDEDIT) { PanelEdit(sparam); return; }
   if(id != CHARTEVENT_OBJECT_CLICK) return;
   if(ObjectGetInteger(0, sparam, OBJPROP_TYPE) != OBJ_BUTTON) return;
   HandleClick(sparam);
  }

// Strategy Tester (visual mode) never calls OnChartEvent: read the button states instead
void PollButtons()
  {
   if(!IsTesting() || !IsVisualMode() || !ShowPanel) return;
   string clicked = "";
   for(int i = ObjectsTotal(0, -1, OBJ_BUTTON) - 1; i >= 0; i--)
     {
      string n = ObjectName(0, i, -1, OBJ_BUTTON);
      if(StringFind(n, pfx) != 0) continue;
      if(ObjectGetInteger(0, n, OBJPROP_STATE) != 0) { clicked = n; break; }
     }
   if(clicked != "") HandleClick(clicked);
  }

void PanelEdit(const string name)
  {
   double v = StringToDouble(ObjectGetString(0, name, OBJPROP_TEXT));
   if(v < 0) v = 0;
   if(name == pfx + "EdSH")  g_pStartH = (int)MathMin(v, 23);
   if(name == pfx + "EdEH")  g_pEndH   = (int)MathMin(v, 23);
   if(name == pfx + "EdTP")  g_pTP     = (int)v;
   if(name == pfx + "EdSL")  g_pSL     = (int)v;
   if(name == pfx + "EdLot") g_pLot    = NormLot(v);
   SaveState();
   SyncEdits();
   ChartRedraw();
  }

void HandleClick(const string name)
  {
   ObjectSetInteger(0, name, OBJPROP_STATE, false);
   Scan();
   if(name == pfx + "BtnTB")      g_allow[SD_BUY]  = !g_allow[SD_BUY];
   else if(name == pfx + "BtnTS") g_allow[SD_SELL] = !g_allow[SD_SELL];
   else if(name == pfx + "BtnPB") g_pause[SD_BUY]  = !g_pause[SD_BUY];
   else if(name == pfx + "BtnPS") g_pause[SD_SELL] = !g_pause[SD_SELL];
   else if(name == pfx + "BtnCB") CloseSide(SD_BUY);
   else if(name == pfx + "BtnCS") CloseSide(SD_SELL);
   else if(name == pfx + "BtnOB" || name == pfx + "BtnOS")
     {
      bool   buy  = (name == pfx + "BtnOB");
      double slD  = (g_pSL > 0) ? g_pSL * Point : (g_atr1 > 0 ? Sensitivity * g_atr1 : 0);
      double tpD  = (g_pTP > 0) ? g_pTP * Point : 0;
      SendMarket(buy ? OP_BUY : OP_SELL, g_pLot, slD, tpD, "GTS manual");
     }
   else if(name == pfx + "BtnNew")
     {
      // new series: enter now in the direction of the current trend, without waiting for the next signal
      CalcSignal();
      if(g_ready)
        {
         int side = (g_tr1 == 1) ? SD_BUY : SD_SELL;
         if(CloseOnOpposite) { CloseSide(1 - side); Scan(); }
         if(EntryAllowed(side)) OpenSignal(side);
         else g_lastError = "new series: entry not allowed now";
        }
     }
   SaveState();
   Scan();
   if(ShowPanel) RefreshPanel();
  }

//+------------------------------------------------------------------+
//| CONTROL PANEL                                                    |
//+------------------------------------------------------------------+
void SyncEdits()
  {
   if(ObjectFind(0, pfx + "EdSH") < 0) return;
   ObjectSetString(0, pfx + "EdSH",  OBJPROP_TEXT, IntegerToString(g_pStartH));
   ObjectSetString(0, pfx + "EdEH",  OBJPROP_TEXT, IntegerToString(g_pEndH));
   ObjectSetString(0, pfx + "EdTP",  OBJPROP_TEXT, IntegerToString(g_pTP));
   ObjectSetString(0, pfx + "EdSL",  OBJPROP_TEXT, IntegerToString(g_pSL));
   ObjectSetString(0, pfx + "EdLot", OBJPROP_TEXT, DoubleToString(g_pLot, 2));
  }

void BuildPanel()
  {
   int x = PanelX, y = PanelY;
   Rect(pfx + "Bg", x, y, CP_W, 410, CP_BG, clrWhite);
   Rect(pfx + "Hd", x, y, CP_W, 44, CP_BLUE, clrWhite);
   Lbl(pfx + "Title", "GBP Trend Signal", x + 34, y + 8, clrWhite, 16);
   Lbl(pfx + "Time", "Time Terminal:", x + 8, y + 52,  CP_BLUE, 11);
   Lbl(pfx + "PB",   "Buy profit: 0",  x + 8, y + 82,  CP_BLUE, 11);
   Lbl(pfx + "PS",   "Sell profit: 0", x + 8, y + 106, CP_BLUE, 11);

   Btn(pfx + "BtnTB", "Trade Buy",  x + 8,   y + 138, 112, 34, CP_RED);
   Btn(pfx + "BtnTS", "Trade Sell", x + 126, y + 138, 112, 34, CP_RED);
   Btn(pfx + "BtnPB", "Pause Buy",  x + 8,   y + 178, 112, 34, CP_GREEN);
   Btn(pfx + "BtnPS", "Pause Sell", x + 126, y + 178, 112, 34, CP_GREEN);

   Lbl(pfx + "LSH", "Start Hour", x + 18,  y + 220, C'110,110,110', 11);
   Lbl(pfx + "LEH", "End Hour",   x + 142, y + 220, C'110,110,110', 11);
   Edt(pfx + "EdSH", "0", x + 8,   y + 244, 112, 30);
   Edt(pfx + "EdEH", "0", x + 126, y + 244, 112, 30);

   Lbl(pfx + "LTP", "TP:", x + 10,  y + 290, C'110,110,110', 11);
   Edt(pfx + "EdTP", "0", x + 46,  y + 284, 74, 30);
   Lbl(pfx + "LSL", "SL:", x + 130, y + 290, C'110,110,110', 11);
   Edt(pfx + "EdSL", "0", x + 164, y + 284, 74, 30);

   Btn(pfx + "BtnCB",  "Close Buy",  x + 8,   y + 326, 112, 34, CP_PURPLE);
   Btn(pfx + "BtnCS",  "Close Sell", x + 126, y + 326, 112, 34, CP_PURPLE);
   Btn(pfx + "BtnNew", "New Series", x + 8,   y + 366, 230, 36, CP_GREEN);

   Btn(pfx + "BtnOB", "Open Buy",  x,       y + 420, 90, 30, CP_PURPLE);
   Edt(pfx + "EdLot", "0.01",      x + 92,  y + 420, 62, 30);
   Btn(pfx + "BtnOS", "Open Sell", x + 156, y + 420, 90, 30, CP_PURPLE);
   Lbl(pfx + "Stat", " ", x, y + 456, clrSilver, 8);
   SyncEdits();
   ChartRedraw();
  }

void RefreshPanel()
  {
   if(ObjectFind(0, pfx + "Bg") < 0) BuildPanel();
   ObjectSetString(0, pfx + "Time", OBJPROP_TEXT, "Time Terminal: " + TimeToString(TimeCurrent(), TIME_SECONDS));
   ObjectSetString(0, pfx + "PB", OBJPROP_TEXT, "Buy profit: "  + DoubleToString(g_pnl[SD_BUY], 2));
   ObjectSetString(0, pfx + "PS", OBJPROP_TEXT, "Sell profit: " + DoubleToString(g_pnl[SD_SELL], 2));
   // Trade: red = signals of that direction are traded, grey = off.  Pause: green = running, orange = paused.
   ObjectSetInteger(0, pfx + "BtnTB", OBJPROP_BGCOLOR, (g_allow[SD_BUY]  ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnTS", OBJPROP_BGCOLOR, (g_allow[SD_SELL] ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnPB", OBJPROP_BGCOLOR, (g_pause[SD_BUY]  ? CP_ORANGE : CP_GREEN));
   ObjectSetInteger(0, pfx + "BtnPS", OBJPROP_BGCOLOR, (g_pause[SD_SELL] ? CP_ORANGE : CP_GREEN));
   ObjectSetString(0, pfx + "BtnPB", OBJPROP_TEXT, (g_pause[SD_BUY]  ? "Resume Buy"  : "Pause Buy"));
   ObjectSetString(0, pfx + "BtnPS", OBJPROP_TEXT, (g_pause[SD_SELL] ? "Resume Sell" : "Pause Sell"));
   ObjectSetString(0, pfx + "Stat", OBJPROP_TEXT, g_status + (g_lastError == "" ? "" : "  |  " + StringSubstr(g_lastError, 0, 40)));
   ChartRedraw();
  }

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

void Lbl(string n, string text, int x, int y, color clr, int size)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_LABEL, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, size);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetString(0, n, OBJPROP_TEXT, (text == "" ? " " : text));
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
  }

void Btn(string n, string text, int x, int y, int w, int h, color bg)
  {
   if(ObjectFind(0, n) < 0) ObjectCreate(0, n, OBJ_BUTTON, 0, 0, 0);
   ObjectSetInteger(0, n, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, n, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, n, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, n, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, n, OBJPROP_YSIZE, h);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 11);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, bg);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, clrWhite);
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
   ObjectSetString(0, n, OBJPROP_FONT, "Arial");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 11);
   ObjectSetInteger(0, n, OBJPROP_ALIGN, ALIGN_CENTER);
   ObjectSetInteger(0, n, OBJPROP_COLOR, C'70,70,70');
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_READONLY, false);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
   ObjectSetInteger(0, n, OBJPROP_ZORDER, 10);
  }
//+------------------------------------------------------------------+
