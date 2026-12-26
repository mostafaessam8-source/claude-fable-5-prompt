//+------------------------------------------------------------------+
//|                                         GBP_Double_Grid_EA.mq4   |
//|  Two-way grid EA for GBPUSD (MetaTrader 4)                       |
//|                                                                  |
//|  - Starts with one BUY and one SELL.                             |
//|  - When one direction reaches its (virtual) take profit it is    |
//|    closed, a new order of that direction is opened, and the      |
//|    OTHER direction receives an additional, larger order.         |
//|  - A basket is closed when price returns to its break-even       |
//|    price plus the take-profit distance.                          |
//|  WARNING: the losing direction grows in volume (martingale       |
//|  style). There is no stop loss per order. High risk.             |
//+------------------------------------------------------------------+
#property copyright "GBP Double Grid EA"
#property version   "1.00"
#property strict
#property description "Two-way grid for GBPUSD: both directions trade, the open direction is multiplied."
#property description "High risk: volume grows against the trend."

enum ENUM_MULT_TYPE
  {
   MULT_TIMES = 0,   // last lot x multiplier
   MULT_PLUS  = 1    // last lot + value
  };
enum ENUM_TP_MODE
  {
   TP_FIXED = 0,     // Fixed TP in points
   TP_ATR   = 1      // ATR based TP
  };
enum ENUM_DECAY_TRIGGER
  {
   DT_FAST  = 0,     // Price closes beyond the fast EMA against the basket
   DT_TREND = 1,     // Full trend reversal (both EMAs + ADX)
   DT_LOSS  = 2      // Whenever the basket is in loss
  };
enum ENUM_STEP_MODE
  {
   STEP_LAST_CYCLE = 0,  // Step grid only when cycling is not possible
   STEP_ALWAYS     = 1   // Always add by step as well
  };

input string          _m1 = "===== MAIN =====";
input double          FirstOrderLot        = 0.01;        // Size of the first order
input bool            EnableAutolot        = true;       // Automatic lot calculation
input double          AutolotDepositPer001 = 2000;        // Deposit per 0.01 lot (autolot)
input ENUM_MULT_TYPE  MultiplierType       = MULT_TIMES;  // How the next order grows
input double          Multiplier           = 1.2;         // Multiplier (or added lots)

input double          PointScale           = 0;           // Multiplies ALL point distances (0 = auto for the symbol, 1 = as written)

input string          _m2 = "===== TAKE PROFIT =====";
input ENUM_TP_MODE    TPMode               = TP_FIXED;    // TP mode
input int             FixedTPPoints        = 200;         // Fixed virtual TP (points) - also the panel TP
input double          ATRTPMultiplier      = 1.0;         // ATR mode: multiplier
input int             ATRPeriod            = 14;          // ATR mode: period
input ENUM_TIMEFRAMES ATRTimeframe         = PERIOD_H1;   // ATR mode: timeframe
input int             IncreaseTPPerOrder   = 10;          // TP increase per order of the other direction (points)

input string          _m2b = "===== FIRST ORDER: TREND ANALYSIS =====";
input bool            UseTrendEntry        = true;        // First order only in the trend direction
input ENUM_TIMEFRAMES TrendTimeframe       = PERIOD_H1;   // Timeframe of the analysis
input int             TrendFastMA          = 50;          // Fast EMA
input int             TrendSlowMA          = 200;         // Slow EMA
input bool            TrendUseADX          = true;        // Require a strong trend (ADX)
input int             TrendADXPeriod       = 14;          // ADX period
input double          TrendADXMinimum      = 20.0;        // Minimum ADX

input string          _m2c = "===== TAKE PROFIT DECAY (trend against the basket) =====";
input bool            EnableTPDecay        = true;        // Lower the TP with time while the trend is against
input ENUM_DECAY_TRIGGER DecayTrigger      = DT_FAST;     // What counts as "trend against the basket"
input int             DecayStartAfterMinutes = 0;         // Wait this long before the TP starts to fall
input double          DecayPointsPerHour   = 100;         // Speed: points per hour
input double          DecayPower           = 1.0;         // 1 = steady, above 1 = faster and faster
input int             DecayMaxLossPoints   = 0;           // Lowest level below break-even (0 = no limit)
input bool            DecayResetOnTrendReturn = true;     // Trend back with the basket: TP returns to normal

input string          _m2d = "===== DRAWDOWN REDUCTION =====";
input bool            EnableDDReduction    = true;        // Close the first and the last order together in profit
input int             DDReductionFromOrder = 4;           // Active from this number of orders in a direction
input double          DDReductionProfitPercent = 10.0;    // Net profit kept, as % of the last order's profit

input string          _m2e = "===== REVERSAL HEDGE =====";
input bool            EnableHedge          = true;        // Open an opposite order when a large basket is caught by a reversal
input int             HedgeFromOrders      = 4;           // Basket size that allows the hedge
input double          HedgeDrawdownPercent = 2.5;        // Also hedge when the basket loss reaches this % of balance (0 = off)
input double          HedgeLotPercent      = 90.0;        // Hedge lot as % of the basket's total lots
input int             HedgeStopLossPoints  = 300;         // Initial stop loss of the hedge (points, 0 = none)
input double          HedgeStopATRMultiplier = 1.5;       // Stop is at least this x ATR (0 = points only)
input int             HedgeTrailStepPoints = 30;          // Move the trailing stop only in steps of this size (points)
input int             HedgeReentryMinutes  = 60;          // Wait after a hedge closes at its stop loss before a new one
input double          HedgeTrailStartATR   = 1.0;         // Trailing starts after this x ATR of profit (0 = use points)
input double          HedgeTrailDistanceATR = 1.5;        // Trailing distance x ATR (0 = use points)
input double          HedgeReentryATR      = 0.5;         // After a trailing exit: hedge again when price passes the exit by this x ATR (0 = off)
input int             HedgeMaxReentries    = 5;           // Maximum such re-entries per basket
input int             HedgeTrailStartPoints = 150;        // Profit that starts the trailing stop (points)
input int             HedgeTrailDistancePoints = 150;     // Trailing distance (points)
input bool            HedgeProfitBank      = true;        // Bank the hedge profit; close the basket once its loss is covered by it
input double          BankKeepPercent      = 10.0;        // Net profit kept when the basket is closed, % of the banked amount
input bool            BankCloseOnContinue  = true;        // Hedge banked, price goes on against the basket: close the basket (no new hedge)
input double          BankWaitHours        = 4.0;         // Hedge banked, basket still not covered after this many hours: close it (0 = wait)
input bool            HedgeNetExposure     = true;        // Hedge only the net position (basket lots minus the opposite basket), one hedge at a time
input int             HedgeDDMinOrders     = 2;           // Drawdown trigger needs at least this many basket orders
input bool            EnableHedgeUnwind    = false;        // Pay off the basket's first order with part of the hedge profit
input double          HedgeUnwindProfitPercent = 10.0;    // Hedge profit closed = loss of that order + this %
input int             HedgeUnwindMinOrders = 2;           // Only while the basket has at least this many orders
input bool            CloseBasketOnHedgeTrail = false;     // Hedge leaves by its trailing stop: close its basket with it
input bool            PauseBasketWhileHedged = false;      // No new basket orders while its hedge is open
input double          HedgeMaxLotPercent   = 100.0;       // All hedge orders together: at most this % of the basket's lots
input double          HedgeAddLotFactor    = 1.0;         // Each added hedge order is this x the one before (1 = same lot)
input bool            HedgeNoAddAfterTrail = false;        // No more hedge orders once the trailing stop has started
input int             HedgeAddStepPoints   = 300;         // Reversal continues: add a hedge order every this many points
input int             HedgeMaxOrders       = 3;           // Maximum hedge orders
input bool            HedgeCloseOnDDReduction = true;     // Close the hedge with first + last order, only if all three net a profit

input string          _m3 = "===== LAST CYCLE =====";
input int             LastCycleStep        = 300;         // Step between orders when cycling is not possible (points)
input double          StepATRMultiplier    = 1.0;         // Step is at least this x ATR (0 = points only)
input double          StepGrowth           = 1.3;         // Each next step is this many times wider (1 = equal steps)
input bool            OneStepPerCandle     = true;        // At most one step order per candle
input ENUM_TIMEFRAMES StepCandleTimeframe  = PERIOD_M15;  // Candle used for that limit
input ENUM_STEP_MODE  StepWorkMode         = STEP_LAST_CYCLE; // Step mode
input int             OneClosurePerCandleAfter = 5;       // One cycle per candle after N orders (0 = off)

input string          _m4 = "===== PROTECTION =====";
input int             Slippage             = 10;          // Maximum slippage (points)
input int             MaxSpreadPoints      = 30;          // Maximum spread (points, 0 = off)
input double          MaximumLot           = 1.0;         // Maximum size of one order
input int             MaxOrdersPerSide     = 6;          // Maximum number of orders of one type
input double          MaxBasketLossPercent = 5.0;         // Hard stop: close a basket (and its hedge) at this loss, % of balance (0 = off)
input bool            EnableMaxDrawdown    = true;        // Equity protection on / off
input double          MaxDrawdownPercent   = 15.0;        // Close everything at this equity loss %
input bool            StopAfterMaxDrawdown = true;        // true = stop trading after it, false = start a new series

input string          _m5 = "===== ADVISOR =====";
input int             MagicNumber          = 481955;      // Magic number
input string          OrdersComment        = "GDG";       // Comment of the orders
input bool            AllowBuy             = true;        // Allow BUY orders
input bool            AllowSell            = true;        // Allow SELL orders
input bool            AllowNewAfterClose   = true;        // Open new orders after a close (new series)
input int             MaxRetries           = 3;           // Retry attempts per request

input string          _m6 = "===== CONTROL PANEL =====";
input bool            ShowPanel            = true;        // Show the panel
input int             PanelX               = 10;          // Panel X
input int             PanelY               = 22;          // Panel Y
input int             PanelStartHour       = 0;           // Start hour, server time (0 and 0 = all day)
input int             PanelEndHour         = 0;           // End hour
input int             PanelSLPoints        = 0;           // Stop loss per order in points (0 = none)
input double          PanelLot             = 0.01;        // Lot of Open Buy / Open Sell
input bool            ShowAccountInfo      = true;        // Balance, equity and daily / weekly / monthly profit
input bool            DrawLevels           = true;        // Lines for entries, targets and stop loss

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

string   pfx = "GDG_";

//--- baskets (rebuilt from the open orders on every tick)
int      g_cnt[2];
double   g_lots[2], g_sumLP[2], g_pnl[2], g_lastLot[2], g_lastPrice[2];
datetime g_lastTime[2];
int      g_firstTicket[2], g_lastTicket[2];
double   g_firstPnl[2], g_lastPnl[2];   // profit of the oldest / newest order
double   g_firstLot[2];            // lot of the oldest order of each direction
datetime g_firstTime[2];
double   g_slPrice[2];             // stop loss nearest to the market per direction (0 = none)

//--- panel / operating state
bool     g_allow[2];
bool     g_pause[2];
bool     g_newSeries = true;
int      g_pStartH = 0, g_pEndH = 0, g_pTP = 0, g_pSL = 0;
double   g_pLot = 0.01;
double   g_peakEquity = 0;
datetime g_cycleBar = 0;
double   g_scale = 1.0;            // factor applied to every distance given in points
double   g_decaySec[2];            // time the trend has been against each basket (seconds)
datetime g_lastTick = 0;
//--- reversal hedge (orders with MagicNumber + 1), indexed by the basket they protect
int      h_cnt[2];
double   h_lots[2], h_pnl[2], h_firstPrice[2], h_firstLot[2], h_lastPrice[2], h_sl[2];
datetime h_firstTime[2], h_lastTime[2];
datetime g_hedgeClosed[2];         // when the last hedge of a basket was closed
int      g_hedgePrev[2];
double   h_sumLP[2];               // lots x open price of the hedge orders (for their average price)
datetime g_epStart[2];             // hedge episode of a basket: time of its first hedge (0 = none)
double   g_bank[2];                // realised result of all hedge orders closed in that episode
int      g_bankTotal = -1;
bool     g_hTrailed[2];            // the open hedge has had its stop trailed
double   g_hLastSL[2];             // its last known stop = the price it leaves at
bool     g_reArmed[2];             // a hedge left by trailing: waiting for price to move on
double   g_reExit[2];              // the exit price of that hedge
int      g_reCount[2];             // re-entries used for the current basket
int      g_hedgeAtCnt[2];          // basket size when its hedge was last opened

double   g_pDay = 0, g_pWeek = 0, g_pMonth = 0;   // closed profit of the account
int      g_statTotal = -1;
datetime g_statDay = 0;
string   g_status = "Starting";
string   g_lastError = "";

//+------------------------------------------------------------------+
//| HELPERS                                                          |
//+------------------------------------------------------------------+
string   GV(string n) { return "GDG_" + IntegerToString(AccountNumber()) + "_" + Symbol() + "_" + IntegerToString(MagicNumber) + "_" + n; }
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

// The point distances are written for GBPUSD. On another symbol the same number of
// points is a very different move (300 points are 30 pips on GBPUSD but only $0.30 on
// 3-digit gold), so in auto mode they are scaled to the same share of the price.
void SetScale()
  {
   g_scale = PointScale;
   if(PointScale <= 0)
     {
      g_scale = 1.0;
      double pricePoints = (Point > 0) ? Bid / Point : 0;
      if(pricePoints <= 0) pricePoints = (Point > 0) ? iClose(Symbol(), PERIOD_D1, 1) / Point : 0;
      double f = pricePoints / 127000.0;          // GBPUSD near 1.27000 = factor 1
      if(f > 1.5 || (f > 0 && f < 0.7)) g_scale = NormalizeDouble(f, 1);
      if(g_scale < 0.1) g_scale = 0.1;
     }
   Print("GBP Double Grid EA | point scale for ", Symbol(), ": x", DoubleToString(g_scale, 1),
         " | TP ", DoubleToString(FixedTPPoints * g_scale, 0), " points, step ",
         DoubleToString(LastCycleStep * g_scale, 0), " points");
  }

// distance to the next step order of a direction: the larger of the point step and
// the ATR step, widened for every order already open, so a one-way move cannot
// fill the whole grid in a few candles
double StepDist(int sd) { return StepDistN(g_cnt[sd]); }

// n = orders already open in the direction
double StepDistN(int n)
  {
   double d = LastCycleStep * g_scale * Point;
   if(StepATRMultiplier > 0)
     {
      double atr = iATR(Symbol(), ATRTimeframe, ATRPeriod, 1);
      if(atr > 0) d = MathMax(d, atr * StepATRMultiplier);
     }
   if(StepGrowth > 1.0 && n > 1) d *= MathPow(StepGrowth, n - 1);
   return d;
  }

double BaseLot()
  {
   double lot = FirstOrderLot;
   if(EnableAutolot && AutolotDepositPer001 > 0) lot = MathFloor(AccountBalance() / AutolotDepositPer001) * 0.01;
   return NormLot(lot);
  }

double NextLot(int sd)
  {
   if(g_cnt[sd] == 0) return BaseLot();
   // grown from the first lot by the number of orders, then rounded to the NEAREST lot step.
   // (Multiplying the last, already rounded lot would keep 0.01 x 1.5 at 0.01 for ever.)
   double first = (g_firstLot[sd] > 0) ? g_firstLot[sd] : BaseLot();
   double lot   = (MultiplierType == MULT_TIMES) ? first * MathPow(Multiplier, g_cnt[sd]) : first + g_cnt[sd] * Multiplier;
   double step  = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(step <= 0) step = 0.01;
   lot = MathRound(lot / step) * step;
   return NormLot(MathMax(lot, g_lastLot[sd]));
  }

bool Retryable(int e)
  {
   return (e == 4 || e == 6 || e == 128 || e == 129 || e == 135 || e == 136 || e == 137 || e == 138 || e == 146);
  }

void LogError(string what, int e)
  {
   g_lastError = TimeToString(TimeCurrent(), TIME_MINUTES) + " " + what + ": error " + IntegerToString(e);
   Print("GBP Double Grid EA | ", what, " failed, error ", e);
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

bool SideAllowed(int sd) { return (g_allow[sd] && !g_pause[sd] && InHours() && SpreadOK()); }

// Market analysis on closed candles of TrendTimeframe.
//   up   : fast EMA above slow EMA, price above the fast EMA, +DI above -DI
//   down : the opposite
// With TrendUseADX the ADX must also show a strong trend. Returns 1, -1 or 0 (no clear trend).
int TrendDir()
  {
   double fast = iMA(Symbol(), TrendTimeframe, TrendFastMA, 0, MODE_EMA, PRICE_CLOSE, 1);
   double slow = iMA(Symbol(), TrendTimeframe, TrendSlowMA, 0, MODE_EMA, PRICE_CLOSE, 1);
   double c    = iClose(Symbol(), TrendTimeframe, 1);
   if(fast <= 0 || slow <= 0 || c <= 0) return 0;
   double pdi = iADX(Symbol(), TrendTimeframe, TrendADXPeriod, PRICE_CLOSE, MODE_PLUSDI, 1);
   double mdi = iADX(Symbol(), TrendTimeframe, TrendADXPeriod, PRICE_CLOSE, MODE_MINUSDI, 1);
   if(TrendUseADX && iADX(Symbol(), TrendTimeframe, TrendADXPeriod, PRICE_CLOSE, MODE_MAIN, 1) < TrendADXMinimum) return 0;
   if(fast > slow && c > fast && pdi > mdi) return 1;
   if(fast < slow && c < fast && pdi < mdi) return -1;
   return 0;
  }

// may a NEW first order of this direction be opened now?
bool TrendAllows(int sd)
  {
   if(!UseTrendEntry) return true;
   int td = TrendDir();
   return (sd == SD_BUY) ? (td == 1) : (td == -1);
  }

// base take-profit distance in points
double BaseTP()
  {
   if(TPMode == TP_ATR)
     {
      double atr = iATR(Symbol(), ATRTimeframe, ATRPeriod, 1);
      if(atr > 0) return atr * ATRTPMultiplier / Point;
     }
   return g_pTP * g_scale;
  }

// take profit of a direction: base + number of orders of the OTHER direction x increase
double TPFor(int sd) { return BaseTP() + g_cnt[1 - sd] * IncreaseTPPerOrder * g_scale; }

//+------------------------------------------------------------------+
//| TRADE REQUESTS                                                   |
//+------------------------------------------------------------------+
int SendMarket(int type, double lot)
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
      double sl = 0;
      if(g_pSL > 0)
        {
         double d = MathMax(g_pSL * g_scale * Point, StopLvl() + (Ask - Bid) + Point);
         sl = NP(buy ? Bid - d : Ask + d);
        }
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NP(buy ? Ask : Bid), Slippage, sl, 0, OrdersComment, MagicNumber, 0,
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

// closes every position of a direction (-1 = both); true when none is left
// close part of a position (the whole of it when the rest would be below the minimum lot)
bool ClosePartial(int ticket, double lots)
  {
   if(!OrderSelect(ticket, SELECT_BY_TICKET) || OrderCloseTime() != 0) return false;
   double step = MarketInfo(Symbol(), MODE_LOTSTEP), minL = MarketInfo(Symbol(), MODE_MINLOT);
   if(step <= 0) step = 0.01;
   if(minL <= 0) minL = step;
   double all = OrderLots();
   lots = MathCeil(lots / step - 0.0000001) * step;
   if(lots < minL) lots = minL;
   if(lots >= all - 0.0000001 || all - lots < minL - 0.0000001) return ClosePosition(ticket);
   lots = NormalizeDouble(lots, 2);
   for(int attempt = 0; attempt < MathMax(1, MaxRetries) + 2; attempt++)
     {
      if(!OrderSelect(ticket, SELECT_BY_TICKET)) return false;
      if(!TradeReady()) { Sleep(300); continue; }
      ResetLastError();
      if(OrderClose(ticket, lots, NP(OrderType() == OP_BUY ? Bid : Ask), Slippage, clrWhite)) return true;
      int err = GetLastError();
      LogError("Partial close #" + IntegerToString(ticket), err);
      if(!Retryable(err)) break;
      Sleep(300);
     }
   return false;
  }

bool CloseSide(int side)
  {
   bool all = true;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      if(side != -1 && t != side) continue;
      if(!ClosePosition(OrderTicket())) all = false;
     }
   return all;
  }

void Scan()
  {
   for(int k = 0; k < 2; k++)
     {
      g_cnt[k] = 0; g_lots[k] = 0; g_sumLP[k] = 0; g_pnl[k] = 0;
      g_lastLot[k] = 0; g_lastPrice[k] = 0; g_lastTime[k] = 0; g_slPrice[k] = 0;
      g_firstLot[k] = 0; g_firstTime[k] = 0;
      g_firstTicket[k] = 0; g_lastTicket[k] = 0; g_firstPnl[k] = 0; g_lastPnl[k] = 0;
     }
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      g_cnt[t]++;
      g_lots[t]  += OrderLots();
      g_sumLP[t] += OrderLots() * OrderOpenPrice();
      g_pnl[t]   += OrderProfit() + OrderSwap() + OrderCommission();
      if(g_firstTime[t] == 0 || OrderOpenTime() < g_firstTime[t])
        {
         g_firstTime[t] = OrderOpenTime();
         g_firstLot[t]  = OrderLots();
         g_firstTicket[t] = OrderTicket();
         g_firstPnl[t]    = OrderProfit() + OrderSwap() + OrderCommission();
        }
      double osl = OrderStopLoss();
      if(osl > 0)
        {
         if(g_slPrice[t] == 0) g_slPrice[t] = osl;
         else g_slPrice[t] = (t == OP_BUY) ? MathMax(g_slPrice[t], osl) : MathMin(g_slPrice[t], osl);
        }
      if(OrderOpenTime() >= g_lastTime[t])
        {
         g_lastTime[t]  = OrderOpenTime();
         g_lastLot[t]   = OrderLots();
         g_lastTicket[t] = OrderTicket();
         g_lastPnl[t]    = OrderProfit() + OrderSwap() + OrderCommission();
         g_lastPrice[t] = OrderOpenPrice();
        }
     }
  }

// Counts the time the trend has been against each basket.
void UpdateDecay()
  {
   datetime now = TimeCurrent();
   // a gap (weekend, terminal closed) counts as one hour at most
   double dt = (g_lastTick > 0) ? MathMin((double)(now - g_lastTick), 3600.0) : 0;
   if(dt < 0) dt = 0;
   g_lastTick = now;
   int    td   = TrendDir();
   double fast = iMA(Symbol(), TrendTimeframe, TrendFastMA, 0, MODE_EMA, PRICE_CLOSE, 1);
   double c    = iClose(Symbol(), TrendTimeframe, 1);
   for(int sd = 0; sd < 2; sd++)
     {
      if(g_cnt[sd] == 0) { g_decaySec[sd] = 0; continue; }
      bool against = (sd == SD_BUY) ? (td == -1) : (td == 1);
      bool with    = (sd == SD_BUY) ? (td == 1)  : (td == -1);
      if(DecayTrigger == DT_FAST && fast > 0 && c > 0)
        {
         // the full trend filter needs both EMAs and the ADX to turn, which can take days;
         // a candle close on the wrong side of the fast EMA shows the reversal much earlier
         against = (sd == SD_BUY) ? (c < fast) : (c > fast);
         with    = !against;
        }
      if(DecayTrigger == DT_LOSS)
        {
         against = (g_pnl[sd] < 0);
         with    = !against;
        }
      if(against)                               g_decaySec[sd] += dt;
      else if(with && DecayResetOnTrendReturn)  g_decaySec[sd] = 0;
      // no clear trend: the counter is kept as it is
     }
   if(!IsTesting())
     {
      GlobalVariableSet(GV("decB"), g_decaySec[0]);
      GlobalVariableSet(GV("decS"), g_decaySec[1]);
     }
  }

// points taken off the take profit of a basket:  speed x hours ^ power
double DecayPoints(int sd)
  {
   if(!EnableTPDecay || g_cnt[sd] == 0) return 0;
   double hours = (g_decaySec[sd] - DecayStartAfterMinutes * 60.0) / 3600.0;
   if(hours <= 0) return 0;
   double d = DecayPointsPerHour * g_scale * MathPow(hours, MathMax(DecayPower, 0.1));
   if(DecayMaxLossPoints > 0) d = MathMin(d, TPFor(sd) + DecayMaxLossPoints * g_scale);
   return d;
  }

// distance of the close level from the basket break-even price, in points.
// Positive = profit. It falls with time and can go below zero (close at a loss).
double TargetPoints(int sd) { return TPFor(sd) - DecayPoints(sd); }

//+------------------------------------------------------------------+
//| REVERSAL HEDGE                                                   |
//+------------------------------------------------------------------+
int  HMagic() { return MagicNumber + 1; }
bool IsHedge() { return (OrderSymbol() == Symbol() && OrderMagicNumber() == HMagic()); }

// hedge orders of basket sd are orders of the OPPOSITE type
void ScanHedge()
  {
   for(int k = 0; k < 2; k++)
     {
      h_cnt[k] = 0; h_lots[k] = 0; h_pnl[k] = 0; h_sumLP[k] = 0; h_firstPrice[k] = 0; h_firstLot[k] = 0;
      h_lastPrice[k] = 0; h_sl[k] = 0; h_firstTime[k] = 0; h_lastTime[k] = 0;
     }
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsHedge()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      int sd = 1 - t;
      h_cnt[sd]++;
      h_lots[sd] += OrderLots();
      h_sumLP[sd] += OrderLots() * OrderOpenPrice();
      h_pnl[sd]  += OrderProfit() + OrderSwap() + OrderCommission();
      if(h_firstTime[sd] == 0 || OrderOpenTime() < h_firstTime[sd])
        { h_firstTime[sd] = OrderOpenTime(); h_firstPrice[sd] = OrderOpenPrice(); h_firstLot[sd] = OrderLots(); }
      if(OrderOpenTime() >= h_lastTime[sd])
        { h_lastTime[sd] = OrderOpenTime(); h_lastPrice[sd] = OrderOpenPrice(); }
      double osl = OrderStopLoss();
      if(osl > 0)
        {
         // unified stop: the one nearest to the market
         if(h_sl[sd] == 0) h_sl[sd] = osl;
         else h_sl[sd] = (t == OP_SELL) ? MathMin(h_sl[sd], osl) : MathMax(h_sl[sd], osl);
        }
     }
  }

void CloseHedge(int sd)
  {
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsHedge()) continue;
      if(OrderType() != 1 - sd) continue;
      ClosePosition(OrderTicket());
     }
   g_hTrailed[sd] = false;       // closed by the EA itself: not a trailing exit
  }

double HedgeATR() { return iATR(Symbol(), ATRTimeframe, ATRPeriod, 1); }

// price at which a hedge that left by trailing is opened again (0 = not waiting)
double ReentryLevel(int sd)
  {
   if(!g_reArmed[sd] || HedgeReentryATR <= 0 || g_reCount[sd] >= HedgeMaxReentries) return 0;
   double d = HedgeATR() * HedgeReentryATR;
   return (sd == SD_BUY) ? g_reExit[sd] - d : g_reExit[sd] + d;
  }

// most lots the hedge of a basket may hold: the set share of the basket and, whatever
// that share is, always at least one lot step LESS than the basket itself
// lots of a basket that nothing covers yet: with net exposure the opposite basket
// already is a hedge for part of it
double HedgeBase(int sd)
  {
   if(!HedgeNetExposure) return g_lots[sd];
   return MathMax(g_lots[sd] - g_lots[1 - sd], 0);
  }

// the basket of an episode is given up: its loss is realised against the banked profit
void CloseEpisode(int sd, string why)
  {
   Print("GBP Double Grid EA | profit bank: ", why, " - closing ", (sd == SD_BUY ? "BUY" : "SELL"), " basket (", DoubleToString(g_pnl[sd], 2),
         ") with banked hedge profit ", DoubleToString(g_bank[sd], 2), " = net ", DoubleToString(g_pnl[sd] + g_bank[sd] + h_pnl[sd], 2));
   CloseSide(sd);
   CloseHedge(sd);
   Scan();
   ScanHedge();
   CleanupEmpty();
  }

double HedgeCap(int sd)
  {
   double step = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(step <= 0) step = 0.01;
   double cap = HedgeBase(sd) - step;
   if(HedgeMaxLotPercent > 0) cap = MathMin(cap, HedgeBase(sd) * HedgeMaxLotPercent / 100.0);
   return MathMax(MathFloor(cap / step + 0.0000001) * step, 0);
  }

int SendHedge(int type, double lot, double sl)
  {
   bool buy = (type == OP_BUY);
   lot = NormLot(lot);
   ResetLastError();
   if(AccountFreeMarginCheck(Symbol(), type, lot) <= 0 || GetLastError() == 134)
     {
      g_lastError = "hedge: not enough margin for " + DoubleToString(lot, 2);
      return -1;
     }
   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!TradeReady()) break;
      double minD = StopLvl() + (Ask - Bid) + Point;
      double s = sl;
      if(s > 0 && (buy ? Bid - s < minD : s - Ask < minD)) s = NP(buy ? Bid - minD : Ask + minD);
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NP(buy ? Ask : Bid), Slippage, (s > 0 ? NP(s) : 0), 0,
                             OrdersComment + " hedge", HMagic(), 0, clrGold);
      if(ticket > 0) return ticket;
      int err = GetLastError();
      LogError("Hedge send", err);
      if(!Retryable(err)) break;
      Sleep(300);
     }
   return -1;
  }

// has the market turned against basket sd?  (closed candle beyond the fast EMA)
bool ReversalAgainst(int sd)
  {
   double fast = iMA(Symbol(), TrendTimeframe, TrendFastMA, 0, MODE_EMA, PRICE_CLOSE, 1);
   double c    = iClose(Symbol(), TrendTimeframe, 1);
   if(fast <= 0 || c <= 0) return false;
   return (sd == SD_BUY) ? (c < fast) : (c > fast);
  }

// Profit bank: everything the hedge orders of a basket have realised since the first
// hedge of the episode - trailing exits add to it, stopped hedges take from it.
void UpdateBank()
  {
   int total = OrdersHistoryTotal();
   if(total == g_bankTotal) return;
   g_bankTotal = total;
   g_bank[0] = 0; g_bank[1] = 0;
   if(g_epStart[0] == 0 && g_epStart[1] == 0) return;
   for(int i = total - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY) || !IsHedge()) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      int sd = 1 - OrderType();
      if(g_epStart[sd] == 0 || OrderCloseTime() < g_epStart[sd]) continue;
      g_bank[sd] += OrderProfit() + OrderSwap() + OrderCommission();
     }
  }

void SetEpisode(int sd, datetime t)
  {
   g_epStart[sd] = t;
   g_bankTotal   = -1;
   if(t == 0) g_bank[sd] = 0;
   if(!IsTesting()) GlobalVariableSet(GV(sd == SD_BUY ? "epB" : "epS"), (double)t);
  }

// no new basket orders: while hedged (if selected) and, with the profit bank, from the
// first hedge until the basket is closed - the risk the hedge has to cover stays fixed
bool BasketPaused(int sd)
  {
   if(PauseBasketWhileHedged && h_cnt[sd] > 0) return true;
   return (HedgeProfitBank && g_epStart[sd] > 0);
  }

// profit the basket itself still has to bring before the episode can be closed
double BankNeed(int sd) { return MathMax(g_bank[sd], 0) * BankKeepPercent / 100.0 - g_bank[sd]; }

// Hedge unwind: when the hedge has earned the loss of the basket's first (furthest)
// order plus a margin, exactly that much hedge profit is closed - oldest hedge orders
// first, the last one in part - together with that basket order. The basket loses its
// worst order at no cost to the balance and the rest of the hedge keeps working.
bool UnwindHedge(int sd)
  {
   if(!EnableHedgeUnwind || HedgeProfitBank || h_cnt[sd] == 0 || g_cnt[sd] < MathMax(HedgeUnwindMinOrders, 1)) return false;
   if(g_firstTicket[sd] == 0 || g_firstPnl[sd] >= 0) return false;
   double target = -g_firstPnl[sd] * (1.0 + MathMax(HedgeUnwindProfitPercent, 0) / 100.0);
   if(h_pnl[sd] < target) return false;
   int hType = 1 - sd;
   //--- profitable hedge orders, oldest first
   int      tk[];
   datetime tm[];
   double   pf[], lt[];
   int n = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsHedge() || OrderType() != hType) continue;
      double pr = OrderProfit() + OrderSwap() + OrderCommission();
      if(pr <= 0) continue;
      ArrayResize(tk, n + 1); ArrayResize(tm, n + 1); ArrayResize(pf, n + 1); ArrayResize(lt, n + 1);
      tk[n] = OrderTicket(); tm[n] = OrderOpenTime(); pf[n] = pr; lt[n] = OrderLots();
      n++;
     }
   double sum = 0;
   for(int a = 0; a < n; a++) sum += pf[a];
   if(sum < target) return false;                 // the profit sits in orders that cannot cover it alone
   for(int a = 0; a < n - 1; a++)
      for(int b = a + 1; b < n; b++)
         if(tm[b] < tm[a])
           {
            int t1 = tk[a]; tk[a] = tk[b]; tk[b] = t1;
            datetime t2 = tm[a]; tm[a] = tm[b]; tm[b] = t2;
            double t3 = pf[a]; pf[a] = pf[b]; pf[b] = t3;
            double t4 = lt[a]; lt[a] = lt[b]; lt[b] = t4;
           }
   Print("GBP Double Grid EA | hedge unwind ", (sd == SD_BUY ? "BUY" : "SELL"), ": first order #", g_firstTicket[sd], " (",
         DoubleToString(g_firstPnl[sd], 2), ") paid by ", DoubleToString(target, 2), " of hedge profit (hedge has ", DoubleToString(h_pnl[sd], 2), ")");
   //--- the profit first, so a failed close never leaves a realised loss alone
   double got = 0;
   for(int a = 0; a < n && got < target - 0.005; a++)
     {
      double need = target - got;
      bool ok;
      if(pf[a] <= need) { ok = ClosePosition(tk[a]); if(ok) got += pf[a]; }
      else              { ok = ClosePartial(tk[a], lt[a] * need / pf[a]); if(ok) got = target; }
      if(!ok) break;
     }
   if(got >= target - 0.005) ClosePosition(g_firstTicket[sd]);
   Scan();
   ScanHedge();
   if(h_cnt[sd] == 0) g_hTrailed[sd] = false;     // used up, not a trailing exit
   return true;
  }

// A basket that has just been closed takes its hedge and its whole hedge episode with
// it. This must run BEFORE a new first order can be opened: otherwise the new basket
// inherits the old profit bank and is closed against it again and again.
void CleanupEmpty()
  {
   for(int sd = 0; sd < 2; sd++)
     {
      if(g_cnt[sd] > 0) continue;
      if(h_cnt[sd] > 0) { CloseHedge(sd); ScanHedge(); }
      g_hedgeAtCnt[sd] = 0; g_hedgePrev[sd] = 0;
      g_reArmed[sd] = false; g_reCount[sd] = 0; g_hTrailed[sd] = false; g_hedgeClosed[sd] = 0;
      if(g_epStart[sd] != 0) SetEpisode(sd, 0);
     }
  }

void ManageHedge()
  {
   ScanHedge();
   for(int sd = 0; sd < 2; sd++)
     {
      if(g_hedgePrev[sd] > 0 && h_cnt[sd] == 0)
        {
         g_hedgeClosed[sd] = TimeCurrent();
         if(g_hTrailed[sd] && g_hLastSL[sd] > 0 && CloseBasketOnHedgeTrail && !HedgeProfitBank && g_cnt[sd] > 0)
           {
            // the hedge held the loss while price fell and its trailing stop says the move
            // is over: leave the basket here too, instead of standing unprotected again
            Print("GBP Double Grid EA | hedge left by trailing at ", DoubleToString(g_hLastSL[sd], Digits), ": closing the ",
                  (sd == SD_BUY ? "BUY" : "SELL"), " basket with it (", g_cnt[sd], " orders, ", DoubleToString(g_pnl[sd], 2), ")");
            CloseSide(sd);
            Scan();
            g_reArmed[sd] = false;
           }
         else if(g_hTrailed[sd] && g_hLastSL[sd] > 0)
           {
            // left by its trailing stop: remember where, and come back if price moves on
            g_reArmed[sd] = true;
            g_reExit[sd]  = g_hLastSL[sd];
            Print("GBP Double Grid EA | hedge left by trailing at ", DoubleToString(g_reExit[sd], Digits),
                  ", re-entry level ", DoubleToString(ReentryLevel(sd), Digits));
           }
         g_hTrailed[sd] = false;
        }
      g_hedgePrev[sd] = h_cnt[sd];
      if(h_cnt[sd] > 0 && h_sl[sd] > 0) g_hLastSL[sd] = h_sl[sd];
      bool hBuy  = (sd == SD_SELL);            // a SELL basket is hedged with BUY orders
      int  hType = hBuy ? OP_BUY : OP_SELL;
      if(g_cnt[sd] == 0)
        {
         g_hedgeAtCnt[sd] = 0;
         g_reArmed[sd] = false; g_reCount[sd] = 0; g_hTrailed[sd] = false;
         if(g_epStart[sd] != 0) SetEpisode(sd, 0);
         if(h_cnt[sd] > 0) { CloseHedge(sd); ScanHedge(); }   // the basket is gone: the hedge has no job left
         continue;
        }
      //--- profit bank: the basket leaves as soon as banked hedge profit (plus what an open
      //    hedge shows) covers its loss and a small net profit is left
      if(HedgeProfitBank && g_epStart[sd] > 0)
        {
         UpdateBank();
         double have = g_bank[sd] + h_pnl[sd];
         double net  = g_pnl[sd] + have;
         if(have > 0 && net > 0 && net >= MathMax(g_bank[sd], 0) * BankKeepPercent / 100.0)
           {
            Print("GBP Double Grid EA | profit bank: closing ", (sd == SD_BUY ? "BUY" : "SELL"), " basket (", DoubleToString(g_pnl[sd], 2),
                  ") against banked hedge profit ", DoubleToString(g_bank[sd], 2), " + open hedge ", DoubleToString(h_pnl[sd], 2),
                  " = net ", DoubleToString(net, 2));
            CloseSide(sd);
            CloseHedge(sd);
            Scan();
            ScanHedge();
            CleanupEmpty();
            continue;
           }
         // the rebound did not come in time: leave while the banked profit is still whole
         if(BankWaitHours > 0 && g_reArmed[sd] && h_cnt[sd] == 0 && g_hedgeClosed[sd] > 0 &&
            TimeCurrent() - g_hedgeClosed[sd] >= (int)(BankWaitHours * 3600))
           {
            CloseEpisode(sd, StringFormat("no rebound in %.1f hours", BankWaitHours));
            continue;
           }
        }
      if(!EnableHedge) continue;
      double mkt = hBuy ? Bid : Ask;           // price at which the hedge would be closed

      //--- first hedge order
      if(h_cnt[sd] == 0)
        {
         if(g_pnl[sd] >= 0 || !SpreadOK()) continue;
         if(HedgeNetExposure && (h_cnt[1 - sd] > 0 || HedgeBase(sd) <= 0)) continue;   // one hedge, for the larger basket only
         double reLvl = ReentryLevel(sd);
         bool   reentry = false;
         if(reLvl > 0)
           {
            // the last hedge left by trailing: only a further move past its exit brings it back
            reentry = (sd == SD_BUY) ? (Bid <= reLvl) : (Ask >= reLvl);
            if(!reentry) continue;
            if(HedgeProfitBank && BankCloseOnContinue)
              {
               CloseEpisode(sd, "price went on past the hedge exit " + DoubleToString(g_reExit[sd], Digits));
               continue;
              }
            Print("GBP Double Grid EA | hedge trigger: re-entry ", g_reCount[sd] + 1, "/", HedgeMaxReentries,
                  " (price passed the trailing exit ", DoubleToString(g_reExit[sd], Digits), ")");
           }
         else
           {
            // once per basket size (with the profit bank the basket no longer grows, so only the wait below applies)
            if(!HedgeProfitBank && g_cnt[sd] <= g_hedgeAtCnt[sd]) continue;
            if(HedgeReentryMinutes > 0 && g_hedgeClosed[sd] > 0 && TimeCurrent() - g_hedgeClosed[sd] < HedgeReentryMinutes * 60) continue;
            // trigger 1: large basket caught by a reversal
            bool byCount = (g_cnt[sd] >= HedgeFromOrders && ReversalAgainst(sd));
            // trigger 2: the floating loss of the basket is a set share of the balance
            double ddLoss = HedgeNetExposure ? -(g_pnl[0] + g_pnl[1]) : -g_pnl[sd];
            double ddPct = (AccountBalance() > 0) ? ddLoss / AccountBalance() * 100.0 : 0;
            bool byDD = (HedgeDrawdownPercent > 0 && ddPct >= HedgeDrawdownPercent && g_cnt[sd] >= HedgeDDMinOrders);
            if(!byCount && !byDD) continue;
            Print("GBP Double Grid EA | hedge trigger: ", (byDD ? StringFormat("drawdown %.1f%%", ddPct) : "order count + reversal"));
           }
         double lot = HedgeBase(sd) * HedgeLotPercent / 100.0;
         lot = MathMin(lot, HedgeCap(sd));
         if(lot < MarketInfo(Symbol(), MODE_MINLOT)) continue;
         double open = hBuy ? Ask : Bid;
         double sl = 0;
         double slDist = HedgeStopLossPoints * g_scale * Point;
         if(HedgeStopATRMultiplier > 0)
            slDist = MathMax(slDist, iATR(Symbol(), ATRTimeframe, ATRPeriod, 1) * HedgeStopATRMultiplier);
         if(slDist > 0) sl = hBuy ? open - slDist : open + slDist;
         Print("GBP Double Grid EA | reversal hedge for ", (sd == SD_BUY ? "BUY" : "SELL"), " basket (", g_cnt[sd],
               " orders, ", DoubleToString(g_lots[sd], 2), " lots): ", (hBuy ? "BUY " : "SELL "), DoubleToString(NormLot(lot), 2));
         if(SendHedge(hType, lot, sl) > 0)
           {
            g_hedgeAtCnt[sd] = g_cnt[sd];
            if(g_epStart[sd] == 0) SetEpisode(sd, TimeCurrent());
            if(reentry) g_reCount[sd]++;
            g_reArmed[sd] = false; g_hTrailed[sd] = false; g_hLastSL[sd] = sl;
            if(!IsTesting()) GlobalVariableSet(GV(sd == SD_BUY ? "hedB" : "hedS"), g_hedgeAtCnt[sd]);
           }
         ScanHedge();
         continue;
        }

      //--- part of the hedge profit pays off the basket's first order
      if(UnwindHedge(sd) && (h_cnt[sd] == 0 || g_cnt[sd] == 0)) continue;

      //--- reversal continues: reinforce the hedge with the same lot, on the unified stop
      //    Smaller every time, never more in total than the set share of the basket (the
      //    account must not end up net against its own basket), and not after trailing began:
      //    an order opened behind the trailing stop can only lose.
      if(h_cnt[sd] < HedgeMaxOrders && HedgeAddStepPoints > 0 && SpreadOK() && !(HedgeNoAddAfterTrail && g_hTrailed[sd]))
        {
         double moved = hBuy ? Ask - h_lastPrice[sd] : h_lastPrice[sd] - Bid;
         if(moved >= HedgeAddStepPoints * g_scale * Point)
           {
            double addLot = h_firstLot[sd] * MathPow(MathMax(HedgeAddLotFactor, 0.01), h_cnt[sd]);
            addLot = MathMin(addLot, HedgeCap(sd) - h_lots[sd]);
            if(addLot >= MarketInfo(Symbol(), MODE_MINLOT))
              {
               SendHedge(hType, addLot, h_sl[sd]);
               ScanHedge();
              }
           }
        }

      //--- unified trailing stop for every hedge order, measured from their AVERAGE price,
      //    so the stop always closes the hedge orders with a net profit
      double havg = (h_lots[sd] > 0) ? h_sumLP[sd] / h_lots[sd] : h_firstPrice[sd];
      double gain = hBuy ? mkt - havg : havg - mkt;
      double hatr   = HedgeATR();
      double trStart = (HedgeTrailStartATR > 0 && hatr > 0)    ? hatr * HedgeTrailStartATR    : HedgeTrailStartPoints * g_scale * Point;
      double trDist  = (HedgeTrailDistanceATR > 0 && hatr > 0) ? hatr * HedgeTrailDistanceATR : HedgeTrailDistancePoints * g_scale * Point;
      if(gain < trStart) continue;
      double cand = NP(hBuy ? mkt - trDist : mkt + trDist);
      if(hBuy ? cand <= havg + Point : cand >= havg - Point) continue;   // would not lock a profit yet
      if((hBuy ? mkt - cand : cand - mkt) < StopLvl() + Point) continue;
      for(int i = OrdersTotal() - 1; i >= 0; i--)
        {
         if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsHedge() || OrderType() != hType) continue;
         double cur = OrderStopLoss();
         double minMove = MathMax(HedgeTrailStepPoints * g_scale, 1) * Point;
         bool better = (cur == 0) || (hBuy ? cand >= cur + minMove : cand <= cur - minMove);
         if(!better) continue;
         if(!TradeReady()) break;
         ResetLastError();
         if(!OrderModify(OrderTicket(), OrderOpenPrice(), cand, OrderTakeProfit(), 0, clrGold))
           {
            int err = GetLastError();
            if(err != 1) LogError("Hedge SL #" + IntegerToString(OrderTicket()), err);
           }
         else { g_hTrailed[sd] = true; g_hLastSL[sd] = cand; }
        }
     }
   ScanHedge();
  }

double BreakEven(int sd) { return (g_lots[sd] > 0) ? g_sumLP[sd] / g_lots[sd] : 0; }

//+------------------------------------------------------------------+
//| STRATEGY                                                         |
//+------------------------------------------------------------------+
void Strategy()
  {
   Scan();

   UpdateDecay();

   //--- equity protection
   double eq = AccountEquity();
   if(g_cnt[0] + g_cnt[1] == 0 || eq > g_peakEquity) g_peakEquity = MathMax(eq, (g_cnt[0] + g_cnt[1] == 0 ? eq : g_peakEquity));
   if(EnableMaxDrawdown && MaxDrawdownPercent > 0 && g_peakEquity > 0 && (g_peakEquity - eq) / g_peakEquity * 100.0 >= MaxDrawdownPercent &&
      g_cnt[0] + g_cnt[1] > 0)
     {
      Print("GBP Double Grid EA | equity protection: closing everything");
      CloseSide(-1);
      CloseHedge(SD_BUY);
      CloseHedge(SD_SELL);
      if(StopAfterMaxDrawdown)
        {
         g_newSeries = false;
         g_lastError = "equity protection hit - press New Series";
        }
      else
        {
         // keep trading: the drawdown is measured again from the equity that is left
         g_lastError  = "equity protection hit - new series started";
         g_peakEquity = AccountEquity();
        }
      SaveState();
      Scan();
      return;
     }

   ScanHedge();
   CleanupEmpty();
   //--- hard stop of a basket: its loss, after everything its hedge has earned or lost,
   //    may never pass the set share of the balance
   if(MaxBasketLossPercent > 0)
     {
      UpdateBank();
      for(int q = 0; q < 2; q++)
        {
         if(g_cnt[q] == 0) continue;
         double netq = g_pnl[q] + h_pnl[q] + (g_epStart[q] > 0 ? g_bank[q] : 0);
         if(netq > -AccountBalance() * MaxBasketLossPercent / 100.0) continue;
         Print("GBP Double Grid EA | basket stop: ", (q == SD_BUY ? "BUY" : "SELL"), " net ", DoubleToString(netq, 2),
               " reached ", DoubleToString(MaxBasketLossPercent, 1), "% of balance - closing it");
         CloseSide(q);
         CloseHedge(q);
         Scan();
         ScanHedge();
         CleanupEmpty();
        }
     }
   //--- 0. drawdown reduction: once a basket is large, its newest order (the biggest lot,
   //       first to turn profitable on a pullback) is closed together with its oldest
   //       order (the furthest from price) as soon as the pair nets a small profit.
   //       The basket gets two orders smaller without waiting for a full recovery.
   if(EnableDDReduction)
     {
      for(int r = 0; r < 2; r++)
        {
         if(g_cnt[r] < MathMax(DDReductionFromOrder, 2)) continue;
         if(g_firstTicket[r] == 0 || g_lastTicket[r] == 0 || g_firstTicket[r] == g_lastTicket[r]) continue;
         double net = g_firstPnl[r] + g_lastPnl[r];
         if(g_lastPnl[r] <= 0 || net <= 0) continue;
         if(net < g_lastPnl[r] * DDReductionProfitPercent / 100.0) continue;
         Print("GBP Double Grid EA | drawdown reduction ", (r == SD_BUY ? "BUY" : "SELL"), ": closing last #", g_lastTicket[r],
               " (", DoubleToString(g_lastPnl[r], 2), ") with first #", g_firstTicket[r], " (", DoubleToString(g_firstPnl[r], 2), ")");
         // the profitable order first, so a failed second close never leaves a realised loss alone
         if(ClosePosition(g_lastTicket[r])) ClosePosition(g_firstTicket[r]);
         // the hedge goes with them only if the three together are a profit;
         // a losing hedge stays on its own stop instead of being closed at the worst moment
         if(HedgeCloseOnDDReduction && h_cnt[r] > 0 && net + h_pnl[r] > 0) CloseHedge(r);
         Scan();
        }
     }

   //--- 1. take profit of a direction: close it, then enlarge the other direction
   for(int sd = 0; sd < 2; sd++)
     {
      if(g_cnt[sd] == 0) continue;
      int    opp = 1 - sd;
      double be  = BreakEven(sd);
      double tp  = TargetPoints(sd) * Point;
      bool   hit = (sd == SD_BUY) ? (Bid >= be + tp) : (Ask <= be - tp);
      bool   decaying = (DecayPoints(sd) > 0);
      // normal take profit needs a real profit; a decayed level may close at a loss
      if(!hit || (!decaying && g_pnl[sd] <= 0)) continue;
      bool   inProfit = (g_pnl[sd] > 0);
      // long one-way moves: at most one cycle per candle once a basket is large
      if(OneClosurePerCandleAfter > 0 && MathMax(g_cnt[0], g_cnt[1]) >= OneClosurePerCandleAfter && g_cycleBar == Time[0]) continue;

      Print("GBP Double Grid EA | take profit: closing ", (sd == SD_BUY ? "BUY" : "SELL"), " (", g_cnt[sd], " orders, ",
            DoubleToString(g_pnl[sd], 2), ")");
      if(!CloseSide(sd)) { Scan(); continue; }
      g_cycleBar = Time[0];
      Scan();
      // the direction that is still open gets one more, larger order
      if(inProfit && g_newSeries && !BasketPaused(opp) && g_cnt[opp] > 0 && g_cnt[opp] < MaxOrdersPerSide && SideAllowed(opp) && SideAllowed(sd))
        {
         SendMarket(opp == SD_BUY ? OP_BUY : OP_SELL, NextLot(opp));
         Scan();
        }
     }

   //--- 2. step grid: when a direction cannot be enlarged by cycling (or always, if selected)
   for(int sd2 = 0; sd2 < 2; sd2++)
     {
      int opp2 = 1 - sd2;
      if(g_cnt[sd2] == 0 || g_cnt[sd2] >= MaxOrdersPerSide || LastCycleStep <= 0) continue;
      // the other direction can only cycle if it is open, or the trend lets it open
      bool cyclingPossible = (g_newSeries && SideAllowed(opp2) && (g_cnt[opp2] > 0 || TrendAllows(opp2)));
      if(cyclingPossible && StepWorkMode != STEP_ALWAYS) continue;
      if(g_pause[sd2] || !g_allow[sd2] || !SpreadOK()) continue;
      // hedged basket: its uncovered part must not grow while price runs against it
      if(BasketPaused(sd2)) continue;
      double against = (sd2 == SD_BUY) ? g_lastPrice[sd2] - Ask : Bid - g_lastPrice[sd2];
      if(OneStepPerCandle && g_lastTime[sd2] >= iTime(Symbol(), StepCandleTimeframe, 0)) continue;
      if(against >= StepDist(sd2))
        {
         SendMarket(sd2 == SD_BUY ? OP_BUY : OP_SELL, NextLot(sd2));
         Scan();
        }
     }

   //--- 3. an empty direction starts again with the first lot
   ScanHedge();
   CleanupEmpty();
   for(int sd3 = 0; sd3 < 2; sd3++)
     {
      if(g_cnt[sd3] > 0 || !g_newSeries || !SideAllowed(sd3)) continue;
      if(!TrendAllows(sd3)) continue;   // first orders follow the trend; no trend = wait
      SendMarket(sd3 == SD_BUY ? OP_BUY : OP_SELL, BaseLot());
      Scan();
     }

   //--- 4. reversal hedge
   ManageHedge();
  }

// closed profit of the whole account for today, this week (from Monday) and this month.
// MT4 only gives the EA the history that is loaded in the "Account History" tab.
void UpdateStats()
  {
   datetime now = TimeCurrent();
   datetime dayStart = now - (now % 86400);
   int total = OrdersHistoryTotal();
   if(total == g_statTotal && dayStart == g_statDay) return;
   g_statTotal = total;
   g_statDay   = dayStart;
   datetime weekStart  = dayStart - ((TimeDayOfWeek(now) + 6) % 7) * 86400;
   datetime monthStart = dayStart - (TimeDay(now) - 1) * 86400;
   g_pDay = 0; g_pWeek = 0; g_pMonth = 0;
   for(int i = total - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      datetime ct = OrderCloseTime();
      if(ct < monthStart && ct < weekStart) continue;
      double pr = OrderProfit() + OrderSwap() + OrderCommission();
      if(ct >= dayStart)   g_pDay   += pr;
      if(ct >= weekStart)  g_pWeek  += pr;
      if(ct >= monthStart) g_pMonth += pr;
     }
  }

//+------------------------------------------------------------------+
//| CHART LINES (also in the visual Strategy Tester)                 |
//+------------------------------------------------------------------+
// one horizontal line with a text label at the right; price 0 removes it
void LevelLine(string id, double price, color clr, int style, string text)
  {
   string ln = pfx + "L_" + id, tx = pfx + "T_" + id;
   if(price <= 0)
     {
      if(ObjectFind(0, ln) >= 0) ObjectDelete(0, ln);
      if(ObjectFind(0, tx) >= 0) ObjectDelete(0, tx);
      return;
     }
   if(ObjectFind(0, ln) < 0)
     {
      ObjectCreate(0, ln, OBJ_HLINE, 0, 0, price);
      ObjectSetInteger(0, ln, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, ln, OBJPROP_HIDDEN, true);
      ObjectSetInteger(0, ln, OBJPROP_BACK, true);
     }
   ObjectSetDouble(0, ln, OBJPROP_PRICE, price);
   ObjectSetInteger(0, ln, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, ln, OBJPROP_STYLE, style);
   ObjectSetInteger(0, ln, OBJPROP_WIDTH, (style == STYLE_SOLID ? 2 : 1));
   ObjectSetString(0, ln, OBJPROP_TEXT, text);

   datetime t = Time[0] + Period() * 60 * 4;
   if(ObjectFind(0, tx) < 0)
     {
      ObjectCreate(0, tx, OBJ_TEXT, 0, t, price);
      ObjectSetString(0, tx, OBJPROP_FONT, "Arial");
      ObjectSetInteger(0, tx, OBJPROP_FONTSIZE, 8);
      ObjectSetInteger(0, tx, OBJPROP_ANCHOR, ANCHOR_RIGHT_LOWER);
      ObjectSetInteger(0, tx, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, tx, OBJPROP_HIDDEN, true);
     }
   ObjectMove(0, tx, 0, t, price);
   ObjectSetInteger(0, tx, OBJPROP_COLOR, clr);
   ObjectSetString(0, tx, OBJPROP_TEXT, text + "  " + DoubleToString(price, Digits));
  }

void DrawLevelLines()
  {
   if(!DrawLevels) return;
   if(IsTesting() && !IsVisualMode()) return;
   for(int sd = 0; sd < 2; sd++)
     {
      bool   buy  = (sd == SD_BUY);
      string name = buy ? "BUY" : "SELL";
      string id   = buy ? "B" : "S";
      // reversal hedge of this basket: entry of its first order and the unified stop
      LevelLine(id + "H",  (h_cnt[sd] > 0 ? h_firstPrice[sd] : 0), clrGold, STYLE_SOLID,
                StringFormat("%s hedge (%d x %.2f)", name, h_cnt[sd], h_lots[sd]));
      LevelLine(id + "HS", (h_cnt[sd] > 0 ? h_sl[sd] : 0), clrGold, STYLE_DASHDOT, name + " hedge stop");
      // price at which the basket's loss is covered by the banked hedge profit
      double bankPx = 0;
      if(HedgeProfitBank && g_epStart[sd] > 0 && g_cnt[sd] > 0 && h_cnt[sd] == 0 && g_bank[sd] > 0)
        {
         double ts = MarketInfo(Symbol(), MODE_TICKSIZE), tv = MarketInfo(Symbol(), MODE_TICKVALUE);
         if(ts > 0 && tv > 0 && g_lots[sd] > 0)
           {
            double dpx = BankNeed(sd) / (g_lots[sd] * tv / ts);
            bankPx = buy ? BreakEven(sd) + dpx : BreakEven(sd) - dpx;
           }
        }
      LevelLine(id + "BK", bankPx, clrAqua, STYLE_DASH, StringFormat("%s exit, bank %.0f", name, g_bank[sd]));
      LevelLine(id + "HR", ((h_cnt[sd] == 0 && g_cnt[sd] > 0) ? ReentryLevel(sd) : 0), clrGold, STYLE_DOT, name + " hedge re-entry");
      if(g_cnt[sd] == 0)
        {
         LevelLine(id + "E", 0, clrNONE, STYLE_SOLID, "");
         LevelLine(id + "T", 0, clrNONE, STYLE_SOLID, "");
         LevelLine(id + "S", 0, clrNONE, STYLE_SOLID, "");
         LevelLine(id + "N", 0, clrNONE, STYLE_SOLID, "");
         continue;
        }
      double be  = BreakEven(sd);
      double tgt = buy ? be + TargetPoints(sd) * Point : be - TargetPoints(sd) * Point;
      color  cE  = buy ? clrDodgerBlue : clrOrangeRed;
      // entry: average (break-even) price of the basket
      LevelLine(id + "E", be, cE, STYLE_SOLID,
                StringFormat("%s entry (%d x %.2f)", name, g_cnt[sd], g_lots[sd]));
      // target: where the basket is closed; falls while the trend is against it
      LevelLine(id + "T", tgt, clrLimeGreen, STYLE_DASH,
                name + (DecayPoints(sd) > 0 ? " target (falling)" : " target"));
      // stop loss of the orders, when one is set
      LevelLine(id + "S", g_slPrice[sd], clrRed, STYLE_DASHDOT, name + " stop loss");
      // next step order against the position
      double nxt = 0;
      if(g_cnt[sd] < MaxOrdersPerSide && LastCycleStep > 0 && !BasketPaused(sd))
         nxt = buy ? g_lastPrice[sd] - StepDist(sd) : g_lastPrice[sd] + StepDist(sd);
      LevelLine(id + "N", nxt, clrGray, STYLE_DOT, name + " next step");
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
   SaveVal("allowB", g_allow[0] ? 1 : 0, AllowBuy ? 1 : 0);
   SaveVal("allowS", g_allow[1] ? 1 : 0, AllowSell ? 1 : 0);
   SaveVal("pauseB", g_pause[0] ? 1 : 0, 0);
   SaveVal("pauseS", g_pause[1] ? 1 : 0, 0);
   SaveVal("series", g_newSeries ? 1 : 0, AllowNewAfterClose ? 1 : 0);
   SaveVal("pSH",  g_pStartH, PanelStartHour);
   SaveVal("pEH",  g_pEndH,   PanelEndHour);
   SaveVal("pTP",  g_pTP,     FixedTPPoints);
   SaveVal("pSL",  g_pSL,     PanelSLPoints);
   SaveVal("pLot", g_pLot,    PanelLot);
  }

void LoadState()
  {
   g_allow[0]  = (LoadVal("allowB", AllowBuy ? 1 : 0) > 0.5);
   g_allow[1]  = (LoadVal("allowS", AllowSell ? 1 : 0) > 0.5);
   g_pause[0]  = (LoadVal("pauseB", 0) > 0.5);
   g_pause[1]  = (LoadVal("pauseS", 0) > 0.5);
   g_newSeries = (LoadVal("series", AllowNewAfterClose ? 1 : 0) > 0.5);
   g_pStartH   = (int)LoadVal("pSH", PanelStartHour);
   g_pEndH     = (int)LoadVal("pEH", PanelEndHour);
   g_pTP       = (int)LoadVal("pTP", FixedTPPoints);
   g_pSL       = (int)LoadVal("pSL", PanelSLPoints);
   g_pLot      = LoadVal("pLot", PanelLot);
   g_hedgeAtCnt[0] = 0; g_hedgeAtCnt[1] = 0;
   for(int z = 0; z < 2; z++) { g_hTrailed[z] = false; g_hLastSL[z] = 0; g_reArmed[z] = false; g_reExit[z] = 0; g_reCount[z] = 0; }
   g_epStart[0] = 0; g_epStart[1] = 0; g_bank[0] = 0; g_bank[1] = 0; g_bankTotal = -1;
   if(!IsTesting() && GlobalVariableCheck(GV("epB"))) g_epStart[0] = (datetime)GlobalVariableGet(GV("epB"));
   if(!IsTesting() && GlobalVariableCheck(GV("epS"))) g_epStart[1] = (datetime)GlobalVariableGet(GV("epS"));
   g_hedgeClosed[0] = 0; g_hedgeClosed[1] = 0; g_hedgePrev[0] = 0; g_hedgePrev[1] = 0;
   if(!IsTesting() && GlobalVariableCheck(GV("hedB"))) g_hedgeAtCnt[0] = (int)GlobalVariableGet(GV("hedB"));
   if(!IsTesting() && GlobalVariableCheck(GV("hedS"))) g_hedgeAtCnt[1] = (int)GlobalVariableGet(GV("hedS"));
   g_decaySec[0] = 0; g_decaySec[1] = 0;
   if(!IsTesting() && GlobalVariableCheck(GV("decB"))) g_decaySec[0] = GlobalVariableGet(GV("decB"));
   if(!IsTesting() && GlobalVariableCheck(GV("decS"))) g_decaySec[1] = GlobalVariableGet(GV("decS"));
  }

//+------------------------------------------------------------------+
//| EVENTS                                                           |
//+------------------------------------------------------------------+
int OnInit()
  {
   LoadState();
   SetScale();
   g_peakEquity = AccountEquity();
   if(StringFind(Symbol(), "GBPUSD") < 0)
      Print("GBP Double Grid EA | note: tuned for GBPUSD, current symbol is ", Symbol());
   Scan();
   ScanHedge();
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
   Strategy();

   if(!IsTesting() && !IsTradeAllowed() && !IsTradeContextBusy()) g_status = "AutoTrading is OFF";
   else if(!g_newSeries)  g_status = "New series OFF - finishing";
   else if(!InHours())    g_status = "Outside trading hours";
   else if(!SpreadOK())   g_status = "Spread too high";
   else
     {
      int td = UseTrendEntry ? TrendDir() : 0;
      g_status = StringFormat("B %d x %.2f  S %d x %.2f  TP %.0f/%.0f", g_cnt[0], g_lots[0], g_cnt[1], g_lots[1],
                              TargetPoints(SD_BUY), TargetPoints(SD_SELL));
      if(MathAbs(g_scale - 1.0) > 0.01) g_status += StringFormat(" (x%.1f)", g_scale);
      for(int k = 0; k < 2; k++)
         if(DecayPoints(k) > 0)
            g_status += StringFormat("  decay %s %.1fh -%.0f", (k == SD_BUY ? "B" : "S"), g_decaySec[k] / 3600.0, DecayPoints(k));
      for(int bk = 0; bk < 2; bk++)
         if(HedgeProfitBank && g_epStart[bk] > 0)
            g_status += StringFormat("  bank %s %+.0f", (bk == SD_BUY ? "B" : "S"), g_bank[bk]);
      for(int h = 0; h < 2; h++)
         if(h_cnt[h] > 0)
            g_status += StringFormat("  hedge %s %d x %.2f %+.2f", (h == SD_BUY ? "B" : "S"), h_cnt[h], h_lots[h], h_pnl[h]);
      if(UseTrendEntry) g_status += (td == 1 ? "  trend UP" : (td == -1 ? "  trend DOWN" : "  no trend - waiting"));
     }
   DrawLevelLines();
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
   if(name == pfx + "EdTP")  g_pTP     = (int)MathMax(v, 1);
   if(name == pfx + "EdSL")  g_pSL     = (int)v;
   if(name == pfx + "EdLot") g_pLot    = NormLot(v);
   SaveState();
   SyncEdits();
   ChartRedraw();
  }

void HandleClick(const string name)
  {
   ObjectSetInteger(0, name, OBJPROP_STATE, false);
   if(name == pfx + "BtnTB")      g_allow[SD_BUY]  = !g_allow[SD_BUY];
   else if(name == pfx + "BtnTS") g_allow[SD_SELL] = !g_allow[SD_SELL];
   else if(name == pfx + "BtnPB") g_pause[SD_BUY]  = !g_pause[SD_BUY];
   else if(name == pfx + "BtnPS") g_pause[SD_SELL] = !g_pause[SD_SELL];
   else if(name == pfx + "BtnCB") CloseSide(SD_BUY);
   else if(name == pfx + "BtnCS") CloseSide(SD_SELL);
   else if(name == pfx + "BtnCH") { CloseHedge(SD_BUY); CloseHedge(SD_SELL); ScanHedge(); }
   else if(name == pfx + "BtnCA") { CloseSide(-1); CloseHedge(SD_BUY); CloseHedge(SD_SELL); ScanHedge(); }
   else if(name == pfx + "BtnOB") SendMarket(OP_BUY,  g_pLot);
   else if(name == pfx + "BtnOS") SendMarket(OP_SELL, g_pLot);
   else if(name == pfx + "BtnNew")
     {
      g_newSeries = !g_newSeries;
      if(g_newSeries) { g_peakEquity = AccountEquity(); g_lastError = ""; }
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
   Rect(pfx + "Bg", x, y, CP_W, 450, CP_BG, clrWhite);
   Rect(pfx + "Hd", x, y, CP_W, 44, CP_BLUE, clrWhite);
   Lbl(pfx + "Title", "GBP Double Grid", x + 40, y + 8, clrWhite, 16);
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
   Btn(pfx + "BtnCH",  "Close Hedge", x + 8,  y + 366, 112, 34, CP_PURPLE);
   Btn(pfx + "BtnCA",  "Close All",  x + 126, y + 366, 112, 34, CP_RED);
   Btn(pfx + "BtnNew", "New Series", x + 8,   y + 406, 230, 36, CP_GREEN);

   Btn(pfx + "BtnOB", "Open Buy",  x,       y + 460, 90, 30, CP_PURPLE);
   Edt(pfx + "EdLot", "0.01",      x + 92,  y + 460, 62, 30);
   Btn(pfx + "BtnOS", "Open Sell", x + 156, y + 460, 90, 30, CP_PURPLE);
   Lbl(pfx + "Stat", " ", x, y + 496, clrSilver, 8);
   if(ShowAccountInfo)
     {
      int iy = y + 514;
      Rect(pfx + "Bg2", x, iy, CP_W, 140, CP_BG, clrWhite);
      string caps[6] = {"Balance:", "Equity:", "Drawdown:", "Today:", "This week:", "This month:"};
      for(int i = 0; i < 6; i++)
        {
         Lbl(pfx + "IC" + IntegerToString(i), caps[i], x + 8,   iy + 6 + i * 22, CP_BLUE, 11);
         Lbl(pfx + "IV" + IntegerToString(i), "0.00",  x + 112, iy + 6 + i * 22, CP_BLUE, 11);
        }
     }
   SyncEdits();
   ChartRedraw();
  }

void RefreshPanel()
  {
   if(ObjectFind(0, pfx + "Bg") < 0) BuildPanel();
   ObjectSetString(0, pfx + "Time", OBJPROP_TEXT, "Time Terminal: " + TimeToString(TimeCurrent(), TIME_SECONDS));
   ObjectSetString(0, pfx + "PB", OBJPROP_TEXT, "Buy profit: "  + DoubleToString(g_pnl[SD_BUY], 2));
   ObjectSetString(0, pfx + "PS", OBJPROP_TEXT, "Sell profit: " + DoubleToString(g_pnl[SD_SELL], 2));
   // Trade: red = direction is traded, grey = off.  Pause: green = running, orange = paused.
   // New Series: green = new orders after a close, grey = finish what is open and stop.
   ObjectSetInteger(0, pfx + "BtnTB", OBJPROP_BGCOLOR, (g_allow[SD_BUY]  ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnTS", OBJPROP_BGCOLOR, (g_allow[SD_SELL] ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnPB", OBJPROP_BGCOLOR, (g_pause[SD_BUY]  ? CP_ORANGE : CP_GREEN));
   ObjectSetInteger(0, pfx + "BtnPS", OBJPROP_BGCOLOR, (g_pause[SD_SELL] ? CP_ORANGE : CP_GREEN));
   ObjectSetString(0, pfx + "BtnPB", OBJPROP_TEXT, (g_pause[SD_BUY]  ? "Resume Buy"  : "Pause Buy"));
   ObjectSetString(0, pfx + "BtnPS", OBJPROP_TEXT, (g_pause[SD_SELL] ? "Resume Sell" : "Pause Sell"));
   ObjectSetInteger(0, pfx + "BtnNew", OBJPROP_BGCOLOR, (g_newSeries ? CP_GREEN : CP_GREY));
   if(ShowAccountInfo && ObjectFind(0, pfx + "IV0") >= 0)
     {
      UpdateStats();
      double bal = AccountBalance();
      double vals[6];
      // current drawdown: how far the equity is below the balance (open losses)
      double dd = MathMax(bal - AccountEquity(), 0);
      vals[0] = bal; vals[1] = AccountEquity(); vals[2] = dd; vals[3] = g_pDay; vals[4] = g_pWeek; vals[5] = g_pMonth;
      for(int i = 0; i < 6; i++)
        {
         string n = pfx + "IV" + IntegerToString(i);
         string txt = DoubleToString(vals[i], 2);
         color  clr = CP_BLUE;
         if(i == 2)
           {
            double pct = (bal > 0) ? dd / bal * 100.0 : 0;
            txt = StringFormat("%.2f  (%.1f%%)", dd, pct);
            clr = (pct >= 10.0) ? CP_RED : (dd > 0 ? clrDarkOrange : CP_GREEN);
           }
         if(i >= 3)
           {
            // profit rows: sign, colour and share of the balance the period started with
            double startBal = bal - vals[i];
            txt = (vals[i] >= 0 ? "+" : "") + txt;
            if(startBal > 0) txt += StringFormat("  (%+.1f%%)", vals[i] / startBal * 100.0);
            clr = (vals[i] >= 0) ? CP_GREEN : CP_RED;
           }
         ObjectSetString(0, n, OBJPROP_TEXT, txt);
         ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
        }
     }
   ObjectSetString(0, pfx + "Stat", OBJPROP_TEXT, g_status + (g_lastError == "" ? "" : "  |  " + StringSubstr(g_lastError, 0, 44)));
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
