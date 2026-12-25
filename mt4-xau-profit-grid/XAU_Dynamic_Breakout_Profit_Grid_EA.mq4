//+------------------------------------------------------------------+
//|                         XAU_Dynamic_Breakout_Profit_Grid_EA.mq4  |
//|              XAU Dynamic Breakout & Profit Grid EA (MetaTrader 4)|
//|                                                                  |
//|  - Buy Stop / Sell Stop straddle that chases the market          |
//|  - Grid (pyramiding) only in the profitable direction            |
//|  - Per-position break-even and trailing stop (fixed / ATR)       |
//|  - Optional basket profit trailing                               |
//|  - Single direction / close-and-reverse / hedging modes          |
//|  - Risk limits, sessions, Stochastic filter, dashboard           |
//|  No martingale, no averaging down, no DLLs.                      |
//+------------------------------------------------------------------+
#property copyright "XAU Dynamic Breakout & Profit Grid EA"
#property version   "1.00"
#property strict
#property description "Gold breakout scalper: chasing stop orders, profit-only grid,"
#property description "break-even, trailing stops, risk protection and dashboard."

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

#define PANEL_W     380
#define ROWS        32
#define ROW_H       15
#define SD_BUY      0
#define SD_SELL     1

//--- enums
enum ENUM_DIST_MODE
  {
   DIST_PRICE  = 0,  // Absolute gold price distance (0.30 = $0.30)
   DIST_POINTS = 1,  // Broker points (300 = $0.30 on 3-digit gold)
   DIST_RANGE  = 2   // Adaptive: multiples of the average candle range
  };
enum ENUM_LOT_MODE
  {
   LOT_FIXED  = 0,   // Fixed lot
   LOT_LINEAR = 1,   // Linear lot increment
   LOT_RISK   = 2    // Risk percentage of balance
  };
enum ENUM_TRAIL_MODE
  {
   TRAIL_FIXED  = 0, // Fixed distance trailing
   TRAIL_ATR    = 1, // ATR dynamic trailing
   TRAIL_BASKET = 2  // Basket profit trailing
  };
enum ENUM_TRADE_MODE
  {
   TM_SINGLE  = 0,   // Mode 1: single direction only
   TM_REVERSE = 1,   // Mode 2: close and reverse
   TM_HEDGE   = 2    // Mode 3: independent BUY and SELL hedging
  };
enum ENUM_STOCH_MODE
  {
   ST_DISABLED = 0,  // Disabled
   ST_CROSS    = 1,  // K/D crossover
   ST_OBOS     = 2,  // Overbought / oversold reversal
   ST_MOMENTUM = 3   // Directional momentum
  };
enum ENUM_PROTECT_MODE
  {
   PR_CLOSE_ALL = 0, // Close all EA positions and stop
   PR_STOP_NEW  = 1  // Keep positions (managed), stop new entries
  };
enum ENUM_SESSION
  {
   SES_ALL     = 0,  // All day
   SES_ASIAN   = 1,  // Asian session
   SES_LONDON  = 2,  // London session
   SES_NEWYORK = 3,  // New York session
   SES_OVERLAP = 4,  // London / New York overlap
   SES_CUSTOM  = 5   // Custom trading hours (server time)
  };

//--- inputs
input string            _g1 = "===== GENERAL =====";
input int               MagicNumber                 = 357701;       // Magic number
input ENUM_DIST_MODE    DistanceMode                = DIST_RANGE;   // Unit of ALL distance inputs
input int               RangeBars                   = 20;           // Adaptive mode: candles averaged
input ENUM_TRADE_MODE   TradingMode                 = TM_SINGLE;   // Direction / reversal mode
input bool              StartTradingOnLoad          = true;         // Start trading when the EA is loaded
input int               Slippage                    = 50;           // Slippage (broker points)
input int               MaxRetries                  = 3;            // Retry attempts per trade request
input int               RetryDelayMs                = 300;          // Delay between retries (ms)

input double            TesterCommissionPerLot      = 7.0;          // Backtest only: round-trip commission per 1.00 lot

input string            _g2 = "===== INITIAL PENDING ORDERS =====";
input double            InitialLot                  = 0.03;         // Lot of the first order
input double            BuyStopDistance             = 1.00;        // Buy Stop distance above Ask
input double            SellStopDistance            = 1.00;        // Sell Stop distance below Bid
input double            InitialStopLoss             = 1.50;        // Stop loss distance
input double            TakeProfit                  = 0.00;         // Take profit distance (0 = off)

input string            _g3 = "===== DYNAMIC PENDING ORDERS =====";
input bool              EnableDynamicPendingOrders  = true;         // Pending orders chase the market
input double            PendingOrderDistance        = 1.00;        // Distance kept while chasing
input double            PendingModifyStep           = 0.20;        // Minimum move before modifying
input int               MinimumModificationIntervalMs = 500;        // Minimum time between modifications (ms)

input string            _g4 = "===== PROFIT GRID / PYRAMIDING =====";
input double            GridStep                    = 1.50;        // Distance between grid entries
input int               MaxBuyPositions             = 5;            // Max BUY positions
input int               MaxSellPositions            = 5;            // Max SELL positions
input bool              RequireProfitableBasket     = true;         // Add only when the basket is in profit
input bool              RequirePreviousPositionProtected = true;    // Newest position must be at break-even
input bool              RequireAllPreviousPositionsProtected = false; // ALL positions must be at break-even

input string            _g5 = "===== LOT MANAGEMENT =====";
input ENUM_LOT_MODE     LotMode                     = LOT_RISK;    // Lot sizing mode
input double            FixedGridLot                = 0.03;         // Fixed mode: lot of grid orders
input double            LotIncrement                = 0.01;         // Linear mode: added per grid level
input double            RiskPercent                 = 0.50;         // Risk mode: % of balance per order
input double            MaximumLot                  = 0.10;         // Maximum lot per order

input string            _g6 = "===== BREAK-EVEN =====";
input bool              EnableBreakEven             = true;         // Enable break-even
input double            BreakEvenTrigger            = 1.00;        // Profit distance that triggers it
input double            BreakEvenOffset             = 0.10;        // Profit locked beyond the entry
input bool              IncludeCommissionAndSwap    = true;         // Add commission and swap to the level

input string            _g7 = "===== TRAILING STOP =====";
input bool              EnableTrailingStop          = true;         // Enable trailing stop
input ENUM_TRAIL_MODE   TrailingMode                = TRAIL_FIXED;  // Trailing mode
input double            TrailingStart               = 1.50;        // Profit distance that starts trailing
input double            TrailingDistance            = 1.00;        // Fixed mode: distance behind price
input double            TrailingStep                = 0.20;        // Minimum improvement per modification
input int               ATRPeriod                   = 14;           // ATR mode: period (chart timeframe)
input double            ATRMultiplier               = 1.5;          // ATR mode: multiplier
input double            BasketTrailStartMoney       = 3.00;         // Basket mode: profit that arms it (money)
input double            BasketLockPercent           = 60.0;         // Basket mode: % of peak profit to lock

input string            _g7b = "===== TREND FILTER (EMA + ADX) =====";
input bool              EnableTrendFilter           = true;         // First entries only in the trend direction
input ENUM_TIMEFRAMES   TrendTimeframe              = PERIOD_M15;   // Timeframe of the filter
input int               TrendMAPeriod               = 50;           // EMA period (direction)
input bool              EnableADXFilter             = true;         // Also require a strong trend (ADX)
input int               ADXPeriod                   = 14;           // ADX period
input double            ADXMinimum                  = 20.0;         // No first entries below this ADX

input string            _g8 = "===== STOCHASTIC FILTER =====";
input bool              EnableStochasticFilter      = false;        // Enable the filter
input ENUM_STOCH_MODE   StochasticMode              = ST_CROSS;     // Filter mode
input int               KPeriod                     = 5;            // %K period
input int               DPeriod                     = 3;            // %D period
input int               Slowing                     = 3;            // Slowing
input double            OverboughtLevel             = 80;           // Overbought level
input double            OversoldLevel               = 20;           // Oversold level

input string            _g9 = "===== RISK MANAGEMENT =====";
input double            MaxSpreadPrice              = 0.20;         // Max spread in gold price (0 = off)
input int               MaxTotalPositions           = 10;           // Max open positions (both sides)
input double            MaxTotalLots                = 0.30;         // Max total open lots
input double            MaxEquityDrawdownPercent    = 15.0;         // Hard stop: equity drawdown % (0 = off)
input double            MaxDailyLossPercent         = 0.0;          // Hard stop: daily loss % (0 = off)
input double            DailyProfitTargetPercent    = 100.0;       // Daily profit target % (0 = off) - editable on the dashboard
input double            MinimumMarginLevelPercent   = 300;          // No entries below this margin level (0 = off)
input int               MaxConsecutiveLosses        = 0;            // Stop after this many losses in a row (0 = off)
input int               CooldownAfterLossSeconds    = 0;           // Pause after a losing trade (seconds)
input ENUM_PROTECT_MODE ProtectionMode              = PR_CLOSE_ALL; // Action when a hard limit is hit
input bool              ResetLocksOnNewDay          = true;         // Drawdown / loss-streak locks reset next day

input string            _g10 = "===== TRADING SESSIONS =====";
input ENUM_SESSION      SessionMode                 = SES_ALL;      // Trading session
input int               ServerGMTOffset             = 0;            // Broker server time minus GMT (hours)
input int               CustomStartHour             = 8;            // Custom: start hour (server time)
input int               CustomStartMinute           = 0;            // Custom: start minute
input int               CustomEndHour               = 20;           // Custom: end hour (server time)
input int               CustomEndMinute             = 0;            // Custom: end minute
input bool              FridayCloseProtection       = true;         // Stop new entries late on Friday
input int               FridayCloseHour             = 21;           // Friday: stop hour (server time)
input bool              FridayClosePositions        = false;        // Friday: also close open positions
input bool              EnableNewsBlackout          = false;        // Pause around the times below
input string            NewsTimes                   = "";           // Daily server times "HH:MM,HH:MM"
input int               NewsMinutesBefore           = 15;           // Minutes before each time
input int               NewsMinutesAfter            = 15;           // Minutes after each time

input string            _g11 = "===== DASHBOARD =====";
input bool              ShowDashboard               = true;         // Show the dashboard
input bool              DetailedDashboard           = false;        // false = control panel, true = statistics panel
input int               PanelStartHour              = 0;            // Control panel: start hour (0 and 0 = all day)
input int               PanelEndHour                = 0;            // Control panel: end hour
input int               PanelTPPoints               = 0;            // Control panel: TP in points (0 = EA setting)
input int               PanelSLPoints               = 0;            // Control panel: SL in points (0 = EA setting)
input double            PanelLot                    = 0.01;         // Control panel: lot of Open Buy / Open Sell
input int               PanelX                      = 10;           // Panel X
input int               PanelY                      = 22;           // Panel Y

//--- per-direction state, rebuilt from the open orders on every tick
struct SideState
  {
   int               n;           // open positions
   double            lots;
   double            pnl;         // net floating profit (profit + swap + commission)
   datetime          firstTime;   // open time of the oldest position
   double            newestOpen;  // furthest entry in the trade direction (latest grid level)
   bool              newestProt;  // that position has SL at break-even or better
   bool              allProt;     // every position has SL at break-even or better
   int               beCnt;       // positions at break-even or better
   int               trailCnt;    // positions whose SL is already trailing beyond break-even
   int               pend;        // ticket of the pending stop order (0 = none)
   double            pendPrice;
   double            pendLot;
   int               dup;         // extra pending order of the same direction (to delete)
  };
SideState S[2];

//--- operating state
bool     g_trading     = false;   // new entries allowed by the user
bool     g_emergency   = false;   // emergency stop pressed
int      g_lock        = 0;       // 0 none, 1 daily limit (auto reset), 2 drawdown / loss streak
int      g_lockDay     = 0;
string   g_lockReason  = "";
string   g_status      = "Initializing";
string   g_lastError   = "";

//--- risk statistics
double   g_peakEquity  = 0;
double   g_ddNow       = 0;       // current equity drawdown %
double   g_ddMax       = 0;       // maximum equity drawdown % seen
double   g_dailyReal   = 0;       // realized profit today
int      g_consLosses  = 0;
datetime g_lastLossTime = 0;
datetime g_lossResetTime = 0;     // losses closed before this time do not count
int      g_histTotal   = -1;
int      g_histDay     = -1;
double   g_basketPeak[2];         // highest basket profit (basket trailing)

//--- throttles
uint     g_lastPendMod[2];        // last pending modification per direction (ms)
uint     g_sendBlockUntil = 0;    // after a failed OrderSend (ms)
uint     g_modBlockUntil  = 0;    // after a failed SL modification (ms)

//--- filters
int      g_newsMin[];             // news times as minutes of the day
double   g_k1 = 0, g_d1 = 0, g_k2 = 0, g_d2 = 0;
bool     g_stBuy = true, g_stSell = true;
bool     g_trBuy = true, g_trSell = true;   // trend filter result
string   g_trendTxt = "OFF";
string   g_sessionTxt = "";
bool     g_sessionOK  = true;

//--- today's closed-trade diagnosis (filled by UpdateHistory)
int      d_trades = 0, d_wins = 0, d_losses = 0;
double   d_winSum = 0, d_lossSum = 0;            // money
int      d_slN = 0, d_beN = 0, d_trN = 0, d_otN = 0;
double   d_slSum = 0, d_beSum = 0, d_trSum = 0, d_otSum = 0;
double   d_lossLife = 0;                         // seconds, summed over losing trades
int      d_fastLoss = 0;                         // losers closed within 60 seconds
double   d_slipSum = 0;                          // price, summed over full stop-loss exits
datetime g_diagFrom = 0;                         // diagnosis counts trades closed after this time
double   d_costs = 0;                            // commission + swap today

//--- control panel state
bool     g_allow[2];               // Trade Buy / Trade Sell: first entries of that direction allowed
bool     g_pause[2];               // Pause Buy / Pause Sell: no new orders of that direction at all
int      g_pStartH = 0, g_pEndH = 0;
int      g_pTP = 0, g_pSL = 0;     // points, 0 = use the EA inputs
double   g_pLot = 0.01;

double   g_dpt = 0;                // daily profit target % in use (dashboard value)
double   g_rangeUnit = 0;         // adaptive distance unit (average candle range)

string   pfx = "XDG_";

//+------------------------------------------------------------------+
//| BASIC HELPERS                                                    |
//+------------------------------------------------------------------+
// saved state belongs to one account: a peak equity from another account must never be reused
string GV(string name)
  {
   return "XDG_" + IntegerToString(AccountNumber()) + "_" + Symbol() + "_" + IntegerToString(MagicNumber) + "_" + name;
  }

// converts a distance input to price units
double Dst(double v)
  {
   if(DistanceMode == DIST_POINTS) return v * Point;
   if(DistanceMode == DIST_RANGE)  return v * g_rangeUnit;
   return v;
  }

// average High-Low of the last closed candles of the chart (plain price data, no indicator).
// In adaptive mode every distance is a multiple of this value, so the EA widens its
// orders and stops when gold is fast and tightens them when it is quiet.
void UpdateRangeUnit()
  {
   static datetime lastBar = 0;
   if(Time[0] == lastBar && g_rangeUnit > 0) return;
   lastBar = Time[0];
   int n = MathMin(MathMax(RangeBars, 1), Bars - 1);
   double sum = 0;
   for(int i = 1; i <= n; i++) sum += High[i] - Low[i];
   double avg = (n > 0) ? sum / n : 0;
   double floorV = MathMax(3.0 * (Ask - Bid), 20 * Point);   // never inside the spread noise
   g_rangeUnit = MathMax(avg, floorV);
  }

// normalizes a price to the broker tick size
double NP(double price)
  {
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(ts <= 0) ts = Point;
   return NormalizeDouble(MathRound(price / ts) * ts, Digits);
  }

double StopLvl()   { return MarketInfo(Symbol(), MODE_STOPLEVEL) * Point; }
double FreezeLvl() { return MarketInfo(Symbol(), MODE_FREEZELEVEL) * Point; }

// account money per 1.00 lot for a 1.0 move of the price
double ValuePerPrice()
  {
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   double tv = MarketInfo(Symbol(), MODE_TICKVALUE);
   if(ts <= 0 || tv <= 0) return 0;
   return tv / ts;
  }

// stop-loss / take-profit distance of new orders: the control panel value (points) when
// it is set, otherwise the EA inputs
double SLDist() { return (g_pSL > 0) ? g_pSL * Point : Dst(InitialStopLoss); }
double TPDist() { return (g_pTP > 0) ? g_pTP * Point : Dst(TakeProfit); }

int Today() { return (int)(TimeCurrent() / 86400); }

bool IsMine()
  {
   return (OrderSymbol() == Symbol() && OrderMagicNumber() == MagicNumber);
  }

string ErrText(int e)
  {
   switch(e)
     {
      case 0:   return "no error";
      case 1:   return "no change";
      case 2:   return "common error";
      case 3:   return "invalid parameters";
      case 4:   return "trade server busy";
      case 6:   return "no connection";
      case 8:   return "too frequent requests";
      case 64:  return "account disabled";
      case 65:  return "invalid account";
      case 128: return "trade timeout";
      case 129: return "invalid price";
      case 130: return "invalid stops";
      case 131: return "invalid volume";
      case 132: return "market closed";
      case 133: return "trade disabled";
      case 134: return "not enough money";
      case 135: return "price changed";
      case 136: return "off quotes";
      case 137: return "broker busy";
      case 138: return "requote";
      case 139: return "order locked";
      case 141: return "too many requests";
      case 145: return "modification denied (too close to market)";
      case 146: return "trade context busy";
      case 148: return "too many orders";
      case 4108: return "invalid ticket";
     }
   return "error " + IntegerToString(e);
  }

bool Retryable(int e)
  {
   return (e == 4 || e == 6 || e == 128 || e == 129 || e == 135 || e == 136 ||
           e == 137 || e == 138 || e == 146);
  }

void LogError(string what, int e)
  {
   g_lastError = TimeToString(TimeCurrent(), TIME_MINUTES) + " " + what + ": " + ErrText(e);
   Print("XAU Grid EA | ", what, " failed | error ", e, " (", ErrText(e), ")");
  }

// waits for a free trade context; false if trading is not possible now
bool TradeReady()
  {
   if(!IsTradeAllowed() && !IsTradeContextBusy()) return false;
   int waited = 0;
   while(IsTradeContextBusy() && waited < 2000)
     {
      Sleep(50);
      waited += 50;
     }
   if(IsTradeContextBusy()) return false;
   RefreshRates();
   return true;
  }

//+------------------------------------------------------------------+
//| TRADE REQUESTS (limited retries, verified results)               |
//+------------------------------------------------------------------+
// places a Buy Stop / Sell Stop; returns the ticket or -1
int SendPending(int type, double price, double lot, string comment)
  {
   if(GetTickCount() < g_sendBlockUntil && !IsTesting()) return -1;
   bool buy = (type == OP_BUYSTOP);
   double extra = 0;

   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!TradeReady()) { g_lastError = "trading not allowed / context busy"; break; }
      double minD = StopLvl() + Point + extra;
      double p = price;
      if(buy  && p < Ask + minD) p = Ask + minD;
      if(!buy && p > Bid - minD) p = Bid - minD;
      p = NP(p);
      double slD = MathMax(SLDist(), StopLvl() + Point);
      double sl  = NP(buy ? p - slD : p + slD);
      double tp  = 0;
      if(TPDist() > 0)
        {
         double tpD = MathMax(TPDist(), StopLvl() + Point);
         tp = NP(buy ? p + tpD : p - tpD);
        }
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, p, Slippage, sl, tp, comment, MagicNumber, 0,
                             (buy ? clrDodgerBlue : clrOrangeRed));
      if(ticket > 0 && OrderSelect(ticket, SELECT_BY_TICKET)) return ticket;
      int err = GetLastError();
      LogError((buy ? "Buy Stop" : "Sell Stop") + " send", err);
      if(err == 130) extra += MathMax(Ask - Bid, 10 * Point);   // invalid stops: widen and retry
      else if(!Retryable(err)) break;
      Sleep(RetryDelayMs);
     }
   g_sendBlockUntil = GetTickCount() + 2000;
   return -1;
  }

// market order from the control panel; it gets the EA magic number, so break-even,
// trailing and the grid manage it like any other position
int OpenMarket(int type, double lot)
  {
   bool buy = (type == OP_BUY);
   lot = NormLot(lot);
   if(!MarginOK(type, lot)) return -1;
   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!TradeReady()) { g_lastError = "trading not allowed / context busy"; break; }
      double price = buy ? Ask : Bid;
      double slD = MathMax(SLDist(), StopLvl() + Point);
      double sl  = NP(buy ? Bid - slD : Ask + slD);
      double tp  = 0;
      if(TPDist() > 0)
        {
         double tpD = MathMax(TPDist(), StopLvl() + Point);
         tp = NP(buy ? Ask + tpD : Bid - tpD);
        }
      ResetLastError();
      int ticket = OrderSend(Symbol(), type, lot, NP(price), Slippage, sl, tp, "XDG manual", MagicNumber, 0,
                             (buy ? clrDodgerBlue : clrOrangeRed));
      if(ticket > 0) return ticket;
      int err = GetLastError();
      LogError((buy ? "Open Buy" : "Open Sell"), err);
      if(!Retryable(err)) break;
      Sleep(RetryDelayMs);
     }
   return -1;
  }

// modifies price / SL / TP of an order; true when the server confirmed it
bool ModifyOrder(int ticket, double price, double sl, double tp, string what)
  {
   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!TradeReady()) break;
      ResetLastError();
      if(OrderModify(ticket, price, sl, tp, 0, clrAqua)) return true;
      int err = GetLastError();
      if(err == 1) return true;            // nothing to change
      LogError(what + " #" + IntegerToString(ticket), err);
      if(!Retryable(err)) break;
      Sleep(RetryDelayMs);
     }
   return false;
  }

bool ClosePosition(int ticket)
  {
   for(int attempt = 0; attempt < MathMax(1, MaxRetries) + 2; attempt++)
     {
      if(!OrderSelect(ticket, SELECT_BY_TICKET)) return false;
      if(OrderCloseTime() != 0) return true;
      if(!TradeReady()) { Sleep(RetryDelayMs); continue; }
      double price = (OrderType() == OP_BUY) ? Bid : Ask;
      ResetLastError();
      if(OrderClose(ticket, OrderLots(), NP(price), Slippage, clrWhite)) return true;
      int err = GetLastError();
      LogError("Close #" + IntegerToString(ticket), err);
      if(!Retryable(err)) break;
      Sleep(RetryDelayMs);
     }
   return false;
  }

bool DeletePending(int ticket)
  {
   for(int attempt = 0; attempt < MathMax(1, MaxRetries); attempt++)
     {
      if(!OrderSelect(ticket, SELECT_BY_TICKET)) return false;
      if(OrderCloseTime() != 0) return true;
      if(OrderType() <= OP_SELL) return false;   // already filled
      if(!TradeReady()) { Sleep(RetryDelayMs); continue; }
      ResetLastError();
      if(OrderDelete(ticket)) return true;
      int err = GetLastError();
      LogError("Delete #" + IntegerToString(ticket), err);
      if(!Retryable(err)) break;
      Sleep(RetryDelayMs);
     }
   return false;
  }

// side: -1 all, SD_BUY, SD_SELL
int CloseSide(int side)
  {
   int closed = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t > OP_SELL) continue;
      if(side != -1 && t != side) continue;
      if(ClosePosition(OrderTicket())) closed++;
     }
   return closed;
  }

void DeleteSidePendings(int side)
  {
   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t <= OP_SELL) continue;
      bool buyPend = (t == OP_BUYSTOP || t == OP_BUYLIMIT);
      if(side == SD_BUY && !buyPend) continue;
      if(side == SD_SELL && buyPend) continue;
      DeletePending(OrderTicket());
     }
  }

//+------------------------------------------------------------------+
//| STATE RECONSTRUCTION                                             |
//+------------------------------------------------------------------+
void ResetSide(SideState &s)
  {
   s.n = 0; s.lots = 0; s.pnl = 0; s.firstTime = 0; s.newestOpen = 0;
   s.newestProt = false; s.allProt = true; s.beCnt = 0; s.trailCnt = 0;
   s.pend = 0; s.pendPrice = 0; s.pendLot = 0; s.dup = 0;
  }

// rebuilds both baskets from the orders that exist right now, so the EA
// continues correctly after a restart and never trusts stale variables
void Scan()
  {
   ResetSide(S[SD_BUY]);
   ResetSide(S[SD_SELL]);
   double trailEdge = Dst(BreakEvenOffset) + Dst(TrailingStep);

   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int    t  = OrderType();
      double op = OrderOpenPrice(), sl = OrderStopLoss();

      if(t == OP_BUY || t == OP_SELL)
        {
         int  sd  = t;
         bool buy = (t == OP_BUY);
         S[sd].n++;
         S[sd].lots += OrderLots();
         S[sd].pnl  += OrderProfit() + OrderSwap() + OrderCommission();
         if(S[sd].firstTime == 0 || OrderOpenTime() < S[sd].firstTime) S[sd].firstTime = OrderOpenTime();

         bool prot = (sl > 0) && (buy ? sl >= op - Point * 0.5 : sl <= op + Point * 0.5);
         if(prot) S[sd].beCnt++;
         else     S[sd].allProt = false;
         if(sl > 0 && (buy ? sl > op + trailEdge : sl < op - trailEdge)) S[sd].trailCnt++;

         bool newer = (S[sd].newestOpen == 0) || (buy ? op > S[sd].newestOpen : op < S[sd].newestOpen);
         if(newer) { S[sd].newestOpen = op; S[sd].newestProt = prot; }
        }
      else if(t == OP_BUYSTOP || t == OP_SELLSTOP)
        {
         int sd = (t == OP_BUYSTOP) ? SD_BUY : SD_SELL;
         if(S[sd].pend == 0)
           {
            S[sd].pend      = OrderTicket();
            S[sd].pendPrice = op;
            S[sd].pendLot   = OrderLots();
           }
         else S[sd].dup = OrderTicket();   // only one pending order per direction
        }
     }
   if(S[SD_BUY].n == 0)  S[SD_BUY].allProt = false;
   if(S[SD_SELL].n == 0) S[SD_SELL].allProt = false;
  }

//+------------------------------------------------------------------+
//| LOT MANAGEMENT                                                   |
//+------------------------------------------------------------------+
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

// lot of the order that will become position number n (0 = first) of a basket
double LotFor(int n)
  {
   double lot = InitialLot;
   if(LotMode == LOT_FIXED)  lot = (n == 0) ? InitialLot : FixedGridLot;
   if(LotMode == LOT_LINEAR) lot = InitialLot + n * LotIncrement;
   if(LotMode == LOT_RISK)
     {
      double perLot = SLDist() * ValuePerPrice();
      if(perLot > 0) lot = AccountBalance() * RiskPercent / 100.0 / perLot;
     }
   return NormLot(lot);
  }

bool MarginOK(int type, double lot)
  {
   ResetLastError();
   double freeAfter = AccountFreeMarginCheck(Symbol(), type, lot);
   if(freeAfter <= 0 || GetLastError() == 134)
     {
      g_lastError = "not enough margin for " + DoubleToString(lot, 2) + " lot";
      return false;
     }
   return true;
  }

// position-count and total-lot limits for one more order
bool LimitsOK(double lot)
  {
   if(MaxTotalPositions > 0 && S[SD_BUY].n + S[SD_SELL].n >= MaxTotalPositions) return false;
   if(MaxTotalLots > 0 && S[SD_BUY].lots + S[SD_SELL].lots + lot > MaxTotalLots + 0.000001) return false;
   return true;
  }

//+------------------------------------------------------------------+
//| BREAK-EVEN AND TRAILING (every tick, every position)             |
//+------------------------------------------------------------------+
double TrailDistance()
  {
   if(TrailingMode == TRAIL_ATR)
     {
      double atr = iATR(Symbol(), 0, ATRPeriod, 1);
      if(atr > 0) return atr * ATRMultiplier;
     }
   return Dst(TrailingDistance);
  }

void ManagePositions()
  {
   if(GetTickCount() < g_modBlockUntil && !IsTesting()) return;
   bool   perPosTrail = (EnableTrailingStop && TrailingMode != TRAIL_BASKET);
   double trD   = TrailDistance();
   double stopL = StopLvl(), frz = FreezeLvl();
   double vpp   = ValuePerPrice();

   for(int i = OrdersTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES) || !IsMine()) continue;
      int t = OrderType();
      if(t != OP_BUY && t != OP_SELL) continue;
      bool   buy = (t == OP_BUY);
      double op  = OrderOpenPrice(), cur = OrderStopLoss();
      double mkt = buy ? Bid : Ask;
      double gain = buy ? mkt - op : op - mkt;
      double cand = 0;

      //--- break-even: entry + offset (+ commission and swap already paid)
      if(EnableBreakEven && gain >= Dst(BreakEvenTrigger))
        {
         double cost = 0;
         if(IncludeCommissionAndSwap && vpp > 0 && OrderLots() > 0)
           {
            double paid = -(OrderCommission() + OrderSwap());
            if(paid > 0) cost = paid / (OrderLots() * vpp);
           }
         double be = NP(buy ? op + Dst(BreakEvenOffset) + cost : op - Dst(BreakEvenOffset) - cost);
         bool better = (cur == 0) || (buy ? be > cur + Point * 0.5 : be < cur - Point * 0.5);
         if(better) cand = be;
        }

      //--- trailing: only when it improves the stop by TrailingStep
      if(perPosTrail && gain >= Dst(TrailingStart))
        {
         double tr = NP(buy ? mkt - trD : mkt + trD);
         bool stepOK = (cur == 0) || (buy ? tr >= cur + Dst(TrailingStep) : tr <= cur - Dst(TrailingStep));
         if(stepOK)
           {
            if(cand == 0) cand = tr;
            else          cand = buy ? MathMax(cand, tr) : MathMin(cand, tr);
           }
        }
      if(cand == 0) continue;

      // never backward, never inside the broker stop / freeze zone
      if(cur != 0 && (buy ? cand <= cur : cand >= cur)) continue;
      if((buy ? mkt - cand : cand - mkt) < stopL + Point) continue;
      if(cur != 0 && frz > 0 && MathAbs(mkt - cur) <= frz) continue;

      if(!ModifyOrder(OrderTicket(), op, cand, OrderTakeProfit(), "SL update"))
        {
         g_modBlockUntil = GetTickCount() + 1000;
         return;
        }
     }
  }

// basket trailing: closes a basket when its profit falls back to a share of its peak
void ManageBasketTrailing()
  {
   for(int sd = 0; sd < 2; sd++)
     {
      if(S[sd].n == 0) { g_basketPeak[sd] = 0; continue; }
      if(!EnableTrailingStop || TrailingMode != TRAIL_BASKET) continue;
      if(S[sd].pnl > g_basketPeak[sd]) g_basketPeak[sd] = S[sd].pnl;
      if(g_basketPeak[sd] < BasketTrailStartMoney) continue;
      double lockLevel = g_basketPeak[sd] * BasketLockPercent / 100.0;
      if(S[sd].pnl <= lockLevel)
        {
         Print("XAU Grid EA | basket trailing closes ", (sd == SD_BUY ? "BUY" : "SELL"),
               " basket | peak ", DoubleToString(g_basketPeak[sd], 2), " now ", DoubleToString(S[sd].pnl, 2));
         DeleteSidePendings(sd);
         CloseSide(sd);
         g_basketPeak[sd] = 0;
        }
     }
  }

//+------------------------------------------------------------------+
//| FILTERS: STOCHASTIC, SESSIONS, NEWS                              |
//+------------------------------------------------------------------+
// Trend filter on closed candles of TrendTimeframe:
//   direction - price above a rising EMA allows BUY, below a falling EMA allows SELL
//   strength  - ADX must be at least ADXMinimum, otherwise the market is ranging
// It only blocks the FIRST order of a direction; grid orders of a winning basket and
// all open positions are managed as usual.
void UpdateTrendFilter()
  {
   g_trBuy = true; g_trSell = true; g_trendTxt = "OFF";
   if(!EnableTrendFilter) return;
   double ma1 = iMA(Symbol(), TrendTimeframe, TrendMAPeriod, 0, MODE_EMA, PRICE_CLOSE, 1);
   double ma4 = iMA(Symbol(), TrendTimeframe, TrendMAPeriod, 0, MODE_EMA, PRICE_CLOSE, 4);
   if(ma1 <= 0 || ma4 <= 0) { g_trendTxt = "waiting for history"; g_trBuy = false; g_trSell = false; return; }
   bool up   = (Bid > ma1 && ma1 > ma4);
   bool down = (Bid < ma1 && ma1 < ma4);
   g_trBuy  = up;
   g_trSell = down;
   g_trendTxt = up ? "UP" : (down ? "DOWN" : "no trend");
   if(EnableADXFilter)
     {
      double adx = iADX(Symbol(), TrendTimeframe, ADXPeriod, PRICE_CLOSE, MODE_MAIN, 1);
      g_trendTxt += StringFormat("  ADX %.0f", adx);
      if(adx < ADXMinimum) { g_trBuy = false; g_trSell = false; g_trendTxt += " (weak)"; }
     }
   g_trendTxt += g_trBuy ? " -> BUY only" : (g_trSell ? " -> SELL only" : " -> no entry");
  }

void UpdateStochastic()
  {
   g_stBuy = true; g_stSell = true;
   // filter off: no indicator is loaded or calculated at all
   if(!EnableStochasticFilter || StochasticMode == ST_DISABLED) return;
   g_k1 = iStochastic(Symbol(), 0, KPeriod, DPeriod, Slowing, MODE_SMA, 0, MODE_MAIN,   1);
   g_d1 = iStochastic(Symbol(), 0, KPeriod, DPeriod, Slowing, MODE_SMA, 0, MODE_SIGNAL, 1);
   g_k2 = iStochastic(Symbol(), 0, KPeriod, DPeriod, Slowing, MODE_SMA, 0, MODE_MAIN,   2);
   g_d2 = iStochastic(Symbol(), 0, KPeriod, DPeriod, Slowing, MODE_SMA, 0, MODE_SIGNAL, 2);

   if(StochasticMode == ST_CROSS)
     {
      g_stBuy  = (g_k1 > g_d1);
      g_stSell = (g_k1 < g_d1);
     }
   else if(StochasticMode == ST_OBOS)
     {
      double k3 = iStochastic(Symbol(), 0, KPeriod, DPeriod, Slowing, MODE_SMA, 0, MODE_MAIN, 3);
      double lo = MathMin(g_k1, MathMin(g_k2, k3));
      double hi = MathMax(g_k1, MathMax(g_k2, k3));
      g_stBuy  = (lo < OversoldLevel   && g_k1 > g_k2);   // was oversold, now turning up
      g_stSell = (hi > OverboughtLevel && g_k1 < g_k2);   // was overbought, now turning down
     }
   else if(StochasticMode == ST_MOMENTUM)
     {
      g_stBuy  = (g_k1 > g_k2 && g_k1 > 50);
      g_stSell = (g_k1 < g_k2 && g_k1 < 50);
     }
  }

bool InWindow(int nowMin, int startMin, int endMin)
  {
   if(startMin == endMin) return true;
   if(startMin < endMin)  return (nowMin >= startMin && nowMin < endMin);
   return (nowMin >= startMin || nowMin < endMin);   // window passes midnight
  }

void ParseNewsTimes()
  {
   ArrayResize(g_newsMin, 0);
   if(StringLen(NewsTimes) < 4) return;
   string parts[];
   int cnt = StringSplit(NewsTimes, ',', parts);
   for(int i = 0; i < cnt; i++)
     {
      string p = StringTrimRight(StringTrimLeft(parts[i]));
      int colon = StringFind(p, ":");
      if(colon < 1) continue;
      int hh = (int)StringToInteger(StringSubstr(p, 0, colon));
      int mm = (int)StringToInteger(StringSubstr(p, colon + 1));
      if(hh < 0 || hh > 23 || mm < 0 || mm > 59) continue;
      int sz = ArraySize(g_newsMin);
      ArrayResize(g_newsMin, sz + 1);
      g_newsMin[sz] = hh * 60 + mm;
     }
  }

// session, Friday and news filters; fills g_sessionTxt
void UpdateSession()
  {
   int srvMin = TimeHour(TimeCurrent()) * 60 + TimeMinute(TimeCurrent());
   int gmtMin = ((srvMin - ServerGMTOffset * 60) % 1440 + 1440) % 1440;
   g_sessionOK  = true;
   g_sessionTxt = "All day";

   if(SessionMode == SES_ASIAN)   { g_sessionOK = InWindow(gmtMin,  0 * 60,  9 * 60); g_sessionTxt = "Asian 00-09 GMT"; }
   if(SessionMode == SES_LONDON)  { g_sessionOK = InWindow(gmtMin,  7 * 60, 16 * 60); g_sessionTxt = "London 07-16 GMT"; }
   if(SessionMode == SES_NEWYORK) { g_sessionOK = InWindow(gmtMin, 12 * 60, 21 * 60); g_sessionTxt = "New York 12-21 GMT"; }
   if(SessionMode == SES_OVERLAP) { g_sessionOK = InWindow(gmtMin, 12 * 60, 16 * 60); g_sessionTxt = "Overlap 12-16 GMT"; }
   if(SessionMode == SES_CUSTOM)
     {
      g_sessionOK  = InWindow(srvMin, CustomStartHour * 60 + CustomStartMinute, CustomEndHour * 60 + CustomEndMinute);
      g_sessionTxt = StringFormat("Custom %02d:%02d-%02d:%02d", CustomStartHour, CustomStartMinute,
                                  CustomEndHour, CustomEndMinute);
     }
   g_sessionTxt += g_sessionOK ? " (open)" : " (closed)";

   if(FridayCloseProtection && DayOfWeek() == 5 && TimeHour(TimeCurrent()) >= FridayCloseHour)
     {
      g_sessionOK  = false;
      g_sessionTxt = "Friday close protection";
     }
   if(g_pStartH != g_pEndH && !InWindow(srvMin, g_pStartH * 60, g_pEndH * 60))
     {
      g_sessionOK  = false;
      g_sessionTxt = StringFormat("Outside panel hours %d-%d", g_pStartH, g_pEndH);
     }
   if(EnableNewsBlackout)
     {
      for(int i = 0; i < ArraySize(g_newsMin); i++)
        {
         int s = ((g_newsMin[i] - NewsMinutesBefore) % 1440 + 1440) % 1440;
         int e = (g_newsMin[i] + NewsMinutesAfter) % 1440;
         if(InWindow(srvMin, s, e))
           {
            g_sessionOK  = false;
            g_sessionTxt = "News blackout";
            break;
           }
        }
     }
  }

//+------------------------------------------------------------------+
//| RISK MANAGEMENT (has priority over the strategy)                 |
//+------------------------------------------------------------------+
void UpdateHistory()
  {
   int total = OrdersHistoryTotal();
   int day   = Today();
   if(total == g_histTotal && day == g_histDay) return;
   g_histTotal = total;
   g_histDay   = day;

   datetime dayStart = (datetime)((long)day * 86400);
   double   daily = 0;
   int      cons = 0;
   bool     streakDone = false;
   datetime lastLoss = 0;
   d_trades = 0; d_wins = 0; d_losses = 0; d_winSum = 0; d_lossSum = 0;
   d_slN = 0; d_beN = 0; d_trN = 0; d_otN = 0; d_slSum = 0; d_beSum = 0; d_trSum = 0; d_otSum = 0;
   d_lossLife = 0; d_fastLoss = 0; d_slipSum = 0; d_costs = 0;
   double slTol  = MathMax(5.0 * (Ask - Bid), 50 * Point);
   double beEdge = Dst(BreakEvenOffset) + Dst(TrailingStep);

   for(int i = total - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(!IsMine()) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      datetime ct = OrderCloseTime();
      double   p  = OrderProfit() + OrderSwap() + OrderCommission();
      if(ct >= dayStart)
        {
         daily += p;
        }
      if(ct >= dayStart && ct >= g_diagFrom)
        {
         bool   hb  = (OrderType() == OP_BUY);
         double hop = OrderOpenPrice(), hcp = OrderClosePrice(), hsl = OrderStopLoss();
         d_trades++;
         d_costs += OrderSwap() + OrderCommission();
         if(p >= 0) { d_wins++; d_winSum += p; }
         else
           {
            d_losses++; d_lossSum += p;
            int life = (int)(ct - OrderOpenTime());
            d_lossLife += life;
            if(life <= 60) d_fastLoss++;
           }
         // how was it closed?
         bool atSL = (StringFind(OrderComment(), "[sl]") >= 0) || (hsl > 0 && MathAbs(hcp - hsl) <= slTol);
         if(!atSL) { d_otN++; d_otSum += p; }
         else
           {
            double lock = hb ? hsl - hop : hop - hsl;      // > 0: the stop was already in profit
            if(lock < -Point * 0.5)
              {
               d_slN++; d_slSum += p;
               d_slipSum += hb ? hsl - hcp : hcp - hsl;    // > 0: filled worse than the stop
              }
            else if(lock <= beEdge + slTol) { d_beN++; d_beSum += p; }
            else                             { d_trN++; d_trSum += p; }
           }
        }
      if(!streakDone)
        {
         if(ct <= g_lossResetTime) streakDone = true;
         else if(p < 0) { cons++; if(lastLoss == 0) lastLoss = ct; }
         else streakDone = true;
        }
      // history is ordered by close time: older than a week cannot matter any more
      if(streakDone && ct < dayStart - 7 * 86400) break;
     }
   g_dailyReal    = daily;
   g_consLosses   = cons;
   g_lastLossTime = lastLoss;
  }

void SetLock(int type, string reason, bool closePositions)
  {
   g_lock       = type;
   g_lockDay    = Today();
   g_lockReason = reason;
   Print("XAU Grid EA | RISK LOCK: ", reason);
   DeleteSidePendings(-1);
   if(closePositions && ProtectionMode == PR_CLOSE_ALL) CloseSide(-1);
   SaveState();
  }

void ClearLock()
  {
   g_lock          = 0;
   g_lockReason    = "";
   g_peakEquity    = AccountEquity();   // drawdown is measured from here again
   g_ddNow         = 0;
   g_lossResetTime = TimeCurrent();     // earlier losses no longer count for the streak
   g_histTotal     = -1;
   SaveState();
  }

// updates statistics and applies the hard limits; true while a lock is active
bool RiskCheck()
  {
   double eq = AccountEquity();
   if(eq > g_peakEquity) g_peakEquity = eq;
   g_ddNow = (g_peakEquity > 0) ? (g_peakEquity - eq) / g_peakEquity * 100.0 : 0;
   if(g_ddNow > g_ddMax) g_ddMax = g_ddNow;
   UpdateHistory();

   if(g_lock != 0)
     {
      bool newDay = (Today() != g_lockDay);
      if(newDay && (g_lock == 1 || ResetLocksOnNewDay)) ClearLock();
      else return true;
     }

   double floating = S[SD_BUY].pnl + S[SD_SELL].pnl;
   double dayStartBal = AccountBalance() - g_dailyReal;
   double dayPct = (dayStartBal > 0) ? (g_dailyReal + floating) / dayStartBal * 100.0 : 0;

   if(MaxEquityDrawdownPercent > 0 && g_ddNow >= MaxEquityDrawdownPercent)
     { SetLock(2, StringFormat("Equity drawdown %.2f%%", g_ddNow), true); return true; }
   if(MaxDailyLossPercent > 0 && dayPct <= -MaxDailyLossPercent)
     { SetLock(1, StringFormat("Daily loss %.2f%%", dayPct), true); return true; }
   if(g_dpt > 0 && dayPct >= g_dpt)
     { SetLock(1, StringFormat("Daily profit target %.2f%%", dayPct), true); return true; }
   if(MaxConsecutiveLosses > 0 && g_consLosses >= MaxConsecutiveLosses)
     { SetLock(2, IntegerToString(g_consLosses) + " consecutive losses", false); return true; }
   return false;
  }

bool SpreadOK()
  {
   return (MaxSpreadPrice <= 0 || (Ask - Bid) <= MaxSpreadPrice + Point * 0.5);
  }

bool MarginLevelOK()
  {
   if(MinimumMarginLevelPercent <= 0 || AccountMargin() <= 0) return true;
   return (AccountEquity() / AccountMargin() * 100.0 >= MinimumMarginLevelPercent);
  }

bool InCooldown()
  {
   if(CooldownAfterLossSeconds <= 0 || g_lastLossTime == 0) return false;
   return ((int)(TimeCurrent() - g_lastLossTime) < CooldownAfterLossSeconds);
  }

//+------------------------------------------------------------------+
//| PENDING ORDERS: INITIAL STRADDLE, CHASING AND PROFIT GRID        |
//+------------------------------------------------------------------+
// may the basket of this direction receive one more position?
bool GridConditionsOK(int sd)
  {
   int maxPos = (sd == SD_BUY) ? MaxBuyPositions : MaxSellPositions;
   if(S[sd].n >= maxPos) return false;
   if(RequireProfitableBasket && S[sd].pnl <= 0) return false;                 // never add to a loser
   if(RequireAllPreviousPositionsProtected && !S[sd].allProt) return false;
   if(RequirePreviousPositionProtected && !S[sd].newestProt) return false;
   return true;
  }

// next grid level of a direction (0 = none)
double NextGridPrice(int sd)
  {
   int maxPos = (sd == SD_BUY) ? MaxBuyPositions : MaxSellPositions;
   if(S[sd].n == 0 || S[sd].n >= maxPos) return 0;
   return NP(sd == SD_BUY ? S[sd].newestOpen + Dst(GridStep) : S[sd].newestOpen - Dst(GridStep));
  }

// hardOK: user, risk and session allow entries. softOK: spread is acceptable now.
void ManagePending(int sd, bool hardOK, bool softOK, bool cooldown)
  {
   bool   buy  = (sd == SD_BUY);
   int    opp  = 1 - sd;
   int    type = buy ? OP_BUYSTOP : OP_SELLSTOP;
   double lotStep = MathMax(MarketInfo(Symbol(), MODE_LOTSTEP), 0.01);

   if(S[sd].dup > 0) DeletePending(S[sd].dup);

   //--- this direction has positions: the pending order is the next grid level
   if(S[sd].n > 0)
     {
      if(!hardOK || g_pause[sd] || !GridConditionsOK(sd))
        {
         if(S[sd].pend > 0) DeletePending(S[sd].pend);
         return;
        }
      double lot   = LotFor(S[sd].n);
      double level = NextGridPrice(sd);
      if(S[sd].pend > 0)
        {
         // an order left over from another role (wrong size or too close to the
         // newest entry) is removed, so one level is never entered twice
         double gap = buy ? S[sd].pendPrice - S[sd].newestOpen : S[sd].newestOpen - S[sd].pendPrice;
         if(MathAbs(S[sd].pendLot - lot) > lotStep * 0.5 || gap < Dst(GridStep) * 0.5)
            DeletePending(S[sd].pend);
         return;   // grid orders wait at their level, they are not moved
        }
      if(!softOK || !LimitsOK(lot) || !MarginOK(buy ? OP_BUY : OP_SELL, lot)) return;
      SendPending(type, level, lot, "XDG grid " + IntegerToString(S[sd].n + 1));
      return;
     }

   //--- this direction is empty: initial / opposite breakout order
   bool allowed = hardOK && (buy ? g_stBuy : g_stSell) && (buy ? g_trBuy : g_trSell) && g_allow[sd] && !g_pause[sd];
   if(S[opp].n > 0 && TradingMode == TM_SINGLE) allowed = false;   // single direction only
   if(!allowed)
     {
      if(S[sd].pend > 0) DeletePending(S[sd].pend);
      return;
     }
   double lot = LotFor(0);
   if(S[sd].pend == 0)
     {
      // cooldown after a loss only delays a NEW first entry; existing orders and
      // the grid of a winning basket are left alone
      if(cooldown) return;
      if(!softOK || !LimitsOK(lot) || !MarginOK(buy ? OP_BUY : OP_SELL, lot)) return;
      double p = buy ? Ask + Dst(BuyStopDistance) : Bid - Dst(SellStopDistance);
      SendPending(type, p, lot, "XDG entry");
      return;
     }
   if(MathAbs(S[sd].pendLot - lot) > lotStep * 0.5) { DeletePending(S[sd].pend); return; }

   //--- chase: a Buy Stop only follows the market DOWN, a Sell Stop only UP.
   //    When price comes toward the order it stays, so the breakout can trigger it.
   if(!EnableDynamicPendingOrders || !softOK) return;
   double desired = NP(buy ? Ask + Dst(PendingOrderDistance) : Bid - Dst(PendingOrderDistance));
   bool   away    = buy ? (desired < S[sd].pendPrice - Dst(PendingModifyStep))
                        : (desired > S[sd].pendPrice + Dst(PendingModifyStep));
   if(!away) return;
   if(!IsTesting() && GetTickCount() - g_lastPendMod[sd] < (uint)MathMax(0, MinimumModificationIntervalMs)) return;

   double frz = FreezeLvl();
   double gapNow = buy ? S[sd].pendPrice - Ask : Bid - S[sd].pendPrice;
   if(frz > 0 && gapNow <= frz) return;
   double minD = StopLvl() + Point;
   if(buy  && desired < Ask + minD) desired = NP(Ask + minD);
   if(!buy && desired > Bid - minD) desired = NP(Bid - minD);
   double slD = MathMax(SLDist(), StopLvl() + Point);
   double sl  = NP(buy ? desired - slD : desired + slD);
   double tp  = 0;
   if(TPDist() > 0) tp = NP(buy ? desired + TPDist() : desired - TPDist());

   g_lastPendMod[sd] = GetTickCount();
   ModifyOrder(S[sd].pend, desired, sl, tp, "Pending move");
  }

//+------------------------------------------------------------------+
//| ENGINE (every tick)                                              |
//+------------------------------------------------------------------+
void Engine()
  {
   UpdateRangeUnit();
   Scan();

   //--- 1. risk first
   bool locked = RiskCheck();
   if(locked) { Scan(); }

   //--- 2. protect what is open (always, even when paused or locked)
   ManagePositions();
   ManageBasketTrailing();
   Scan();

   //--- 3. direction rules
   if(TradingMode == TM_REVERSE && S[SD_BUY].n > 0 && S[SD_SELL].n > 0)
     {
      // the opposite entry was triggered: close the basket that was there first
      int older = (S[SD_BUY].firstTime <= S[SD_SELL].firstTime) ? SD_BUY : SD_SELL;
      Print("XAU Grid EA | reverse: closing ", (older == SD_BUY ? "BUY" : "SELL"), " basket");
      DeleteSidePendings(older);
      CloseSide(older);
      Scan();
     }

   //--- 4. filters
   UpdateTrendFilter();
   UpdateStochastic();
   UpdateSession();
   if(!g_sessionOK && FridayClosePositions && FridayCloseProtection && DayOfWeek() == 5 &&
      TimeHour(TimeCurrent()) >= FridayCloseHour && (S[SD_BUY].n + S[SD_SELL].n) > 0)
     {
      CloseSide(-1);
      Scan();
     }

   bool marginOK = MarginLevelOK();
   bool cooldown = InCooldown();
   bool hardOK   = g_trading && !g_emergency && !locked && g_sessionOK && marginOK;
   bool softOK   = SpreadOK();

   //--- 5. status text
   if(g_emergency)       g_status = "EMERGENCY STOP - press START";
   else if(locked)       g_status = "LOCKED: " + g_lockReason;
   else if(!g_trading)   g_status = "PAUSED - positions still managed";
   else if(!IsTesting() && !IsTradeAllowed() && !IsTradeContextBusy())
                         g_status = "AutoTrading is OFF - enable it in MT4";
   else if(!g_sessionOK) g_status = "Waiting: " + g_sessionTxt;
   else if(!marginOK)    g_status = "Waiting: margin level too low";
   else if(cooldown)     g_status = "TRADING - cooldown for new entries";
   else if(!softOK)      g_status = "Waiting: spread too high";
   else                  g_status = "TRADING";

   // every change of state is written to the Experts / Journal tab
   static string lastStatus = "";
   if(g_status != lastStatus)
     {
      Print("XAU Grid EA | status: ", g_status);
      lastStatus = g_status;
     }

   //--- 6. orders
   ManagePending(SD_BUY,  hardOK, softOK, cooldown);
   ManagePending(SD_SELL, hardOK, softOK, cooldown);
  }

//+------------------------------------------------------------------+
//| PERSISTENCE                                                      |
//+------------------------------------------------------------------+
// a control panel value is kept across restarts until its input is changed in the settings window
void SavePanelVal(string name, double value, double inputValue)
  {
   GlobalVariableSet(GV(name), value);
   GlobalVariableSet(GV(name + "_in"), inputValue);
  }

double LoadPanelVal(string name, double inputValue)
  {
   if(IsTesting() || !GlobalVariableCheck(GV(name)) || !GlobalVariableCheck(GV(name + "_in"))) return inputValue;
   if(MathAbs(GlobalVariableGet(GV(name + "_in")) - inputValue) > 0.0000001) return inputValue;
   return GlobalVariableGet(GV(name));
  }

void SaveState()
  {
   if(IsTesting()) return;
   GlobalVariableSet(GV("trading"), g_trading ? 1 : 0);
   GlobalVariableSet(GV("emerg"),   g_emergency ? 1 : 0);
   GlobalVariableSet(GV("lock"),    g_lock);
   GlobalVariableSet(GV("lockday"), g_lockDay);
   GlobalVariableSet(GV("peak"),    g_peakEquity);
   GlobalVariableSet(GV("ddmax"),   g_ddMax);
   GlobalVariableSet(GV("lossrst"), (double)g_lossResetTime);
   GlobalVariableSet(GV("diagfrom"), (double)g_diagFrom);
   SavePanelVal("allowB", g_allow[0] ? 1 : 0, 1);
   SavePanelVal("allowS", g_allow[1] ? 1 : 0, 1);
   SavePanelVal("pauseB", g_pause[0] ? 1 : 0, 0);
   SavePanelVal("pauseS", g_pause[1] ? 1 : 0, 0);
   SavePanelVal("pSH",  g_pStartH, PanelStartHour);
   SavePanelVal("pEH",  g_pEndH,   PanelEndHour);
   SavePanelVal("pTP",  g_pTP,     PanelTPPoints);
   SavePanelVal("pSL",  g_pSL,     PanelSLPoints);
   SavePanelVal("pLot", g_pLot,    PanelLot);
   GlobalVariableSet(GV("dpt"),     g_dpt);
   GlobalVariableSet(GV("dptin"),   DailyProfitTargetPercent);
   GlobalVariableSet(GV("bpk0"),    g_basketPeak[0]);
   GlobalVariableSet(GV("bpk1"),    g_basketPeak[1]);
  }

void LoadState()
  {
   g_trading    = StartTradingOnLoad;
   g_dpt        = DailyProfitTargetPercent;
   g_allow[0]   = (LoadPanelVal("allowB", 1) > 0.5);
   g_allow[1]   = (LoadPanelVal("allowS", 1) > 0.5);
   g_pause[0]   = (LoadPanelVal("pauseB", 0) > 0.5);
   g_pause[1]   = (LoadPanelVal("pauseS", 0) > 0.5);
   g_pStartH    = (int)LoadPanelVal("pSH", PanelStartHour);
   g_pEndH      = (int)LoadPanelVal("pEH", PanelEndHour);
   g_pTP        = (int)LoadPanelVal("pTP", PanelTPPoints);
   g_pSL        = (int)LoadPanelVal("pSL", PanelSLPoints);
   g_pLot       = LoadPanelVal("pLot", PanelLot);
   // the dashboard value is kept until the input itself is changed in the settings window
   if(!IsTesting() && GlobalVariableCheck(GV("dpt")) && GlobalVariableCheck(GV("dptin")) &&
      MathAbs(GlobalVariableGet(GV("dptin")) - DailyProfitTargetPercent) < 0.0001)
      g_dpt = GlobalVariableGet(GV("dpt"));
   g_peakEquity = AccountEquity();
   if(IsTesting() || !GlobalVariableCheck(GV("trading"))) return;
   g_trading       = (GlobalVariableGet(GV("trading")) > 0.5);
   g_emergency     = (GlobalVariableGet(GV("emerg")) > 0.5);
   // locks are not restored: the limits that are enabled NOW are checked again on the
   // first tick from the account history, so a limit that was switched off cannot stay locked
   g_peakEquity    = MathMax(GlobalVariableGet(GV("peak")), AccountEquity());
   g_ddMax         = GlobalVariableGet(GV("ddmax"));
   g_lossResetTime = (datetime)(long)GlobalVariableGet(GV("lossrst"));
   if(GlobalVariableCheck(GV("diagfrom"))) g_diagFrom = (datetime)(long)GlobalVariableGet(GV("diagfrom"));
   g_basketPeak[0] = GlobalVariableGet(GV("bpk0"));
   g_basketPeak[1] = GlobalVariableGet(GV("bpk1"));
  }

//+------------------------------------------------------------------+
//| EVENTS                                                           |
//+------------------------------------------------------------------+
bool g_loaded = false;

int OnInit()
  {
   if(!g_loaded)
     {
      g_basketPeak[0] = 0; g_basketPeak[1] = 0;
      g_lastPendMod[0] = 0; g_lastPendMod[1] = 0;
      LoadState();
      g_loaded = true;
     }
   if(StringFind(Symbol(), "XAU") < 0 && StringFind(Symbol(), "GOLD") < 0)
      Print("XAU Grid EA | warning: built for gold, current symbol is ", Symbol());
   Print("XAU Grid EA | ", Symbol(), " digits ", Digits, " point ", DoubleToString(Point, Digits),
         " tick size ", DoubleToString(MarketInfo(Symbol(), MODE_TICKSIZE), Digits),
         " stop level ", DoubleToString(StopLvl(), Digits),
         " | 1.00 of price = ", DoubleToString(1.0 / Point, 0), " points");
   if(DistanceMode == DIST_POINTS && GridStep < 5)
      Print("XAU Grid EA | warning: DistanceMode is POINTS but the distances look like prices (e.g. GridStep ",
            DoubleToString(GridStep, 2), "). Use 300 for $0.30 on 3-digit gold.");

   ParseNewsTimes();
   UpdateRangeUnit();
   Scan();
   UpdateTrendFilter();
   UpdateStochastic();
   UpdateSession();
   if(ShowDashboard) { BuildPanel(); RefreshPanel(); }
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

// Strategy Tester: MT4 does not charge commission in backtests, so the real cost is
// subtracted here. The value is printed in the Journal and shown as "OnTester result"
// in the optimization table, where the results can be sorted by it.
double OnTester()
  {
   double net = 0, lots = 0;
   int    trades = 0;
   for(int i = OrdersHistoryTotal() - 1; i >= 0; i--)
     {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY) || !IsMine()) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      net  += OrderProfit() + OrderSwap() + OrderCommission();
      lots += OrderLots();
      trades++;
     }
   double commission = lots * TesterCommissionPerLot;
   Print("XAU Grid EA | backtest: ", trades, " trades, ", DoubleToString(lots, 2), " lots, net ",
         DoubleToString(net, 2), ", estimated commission ", DoubleToString(commission, 2),
         ", net after commission ", DoubleToString(net - commission, 2));
   return NormalizeDouble(net - commission, 2);
  }

void OnTick()
  {
   PollButtons();
   Engine();
   Scan();
   if(ShowDashboard) RefreshPanel();
  }

void OnTimer()
  {
   if(!ShowDashboard) return;
   Scan();
   RefreshPanel();
  }

void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
  {
   if(id == CHARTEVENT_OBJECT_ENDEDIT && sparam == pfx + "EdDPT")
     {
      SetDailyTarget(StringToDouble(ObjectGetString(0, sparam, OBJPROP_TEXT)));
      return;
     }
   if(id == CHARTEVENT_OBJECT_ENDEDIT && StringFind(sparam, pfx + "Ed") == 0)
     {
      PanelEdit(sparam);
      return;
     }
   if(id != CHARTEVENT_OBJECT_CLICK) return;
   if(StringFind(sparam, pfx) != 0)  return;
   if(ObjectGetInteger(0, sparam, OBJPROP_TYPE) != OBJ_BUTTON) return;
   HandleClick(sparam);
  }

// Strategy Tester (visual mode) never calls OnChartEvent: read the button states instead
void PollButtons()
  {
   if(!IsTesting() || !IsVisualMode() || !ShowDashboard) return;
   string clicked = "";
   for(int i = ObjectsTotal(0, -1, OBJ_BUTTON) - 1; i >= 0; i--)
     {
      string n = ObjectName(0, i, -1, OBJ_BUTTON);
      if(StringFind(n, pfx) != 0) continue;
      if(ObjectGetInteger(0, n, OBJPROP_STATE) != 0) { clicked = n; break; }
     }
   if(clicked != "") HandleClick(clicked);
  }

// new daily profit target from the dashboard (0 = off)
void SetDailyTarget(double v)
  {
   if(v < 0) v = 0;
   if(v > 100000) v = 100000;
   g_dpt = NormalizeDouble(v, 2);
   if(g_lock == 1) ClearLock();   // checked again with the new value on the next tick
   SaveState();
   ObjectSetString(0, pfx + "EdDPT", OBJPROP_TEXT, DoubleToString(g_dpt, 1));
   Print("XAU Grid EA | daily profit target set to ", DoubleToString(g_dpt, 2), "%");
   ChartRedraw();
  }

// a value typed into one of the control panel fields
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
   SyncPanelEdits();
   ChartRedraw();
  }

void SyncPanelEdits()
  {
   if(ObjectFind(0, pfx + "EdSH") < 0) return;
   ObjectSetString(0, pfx + "EdSH",  OBJPROP_TEXT, IntegerToString(g_pStartH));
   ObjectSetString(0, pfx + "EdEH",  OBJPROP_TEXT, IntegerToString(g_pEndH));
   ObjectSetString(0, pfx + "EdTP",  OBJPROP_TEXT, IntegerToString(g_pTP));
   ObjectSetString(0, pfx + "EdSL",  OBJPROP_TEXT, IntegerToString(g_pSL));
   ObjectSetString(0, pfx + "EdLot", OBJPROP_TEXT, DoubleToString(g_pLot, 2));
  }

void HandleClick(const string name)
  {
   ObjectSetInteger(0, name, OBJPROP_STATE, false);

   if(name == pfx + "BtnTB")      g_allow[SD_BUY]  = !g_allow[SD_BUY];
   else if(name == pfx + "BtnTS") g_allow[SD_SELL] = !g_allow[SD_SELL];
   else if(name == pfx + "BtnPB") g_pause[SD_BUY]  = !g_pause[SD_BUY];
   else if(name == pfx + "BtnPS") g_pause[SD_SELL] = !g_pause[SD_SELL];
   else if(name == pfx + "BtnOB") { Print("XAU Grid EA | OPEN BUY pressed");  OpenMarket(OP_BUY,  g_pLot); }
   else if(name == pfx + "BtnOS") { Print("XAU Grid EA | OPEN SELL pressed"); OpenMarket(OP_SELL, g_pLot); }
   else if(name == pfx + "BtnNew")
     {
      // new series: clears stops and locks, removes the old pending orders, starts again
      g_emergency = false;
      g_trading   = true;
      if(g_lock != 0) ClearLock();
      DeleteSidePendings(-1);
      Print("XAU Grid EA | NEW SERIES pressed");
     }

   if(name == pfx + "BtnStart")
     {
      g_emergency = false;
      g_trading   = true;
      // START clears every lock; a limit that is still enabled and still exceeded
      // locks again on the next tick
      if(g_lock != 0) ClearLock();
      Print("XAU Grid EA | START pressed");
     }
   else if(name == pfx + "BtnPause")
     {
      g_trading = false;
      DeleteSidePendings(-1);
      Print("XAU Grid EA | PAUSE pressed - pending orders removed, positions stay managed");
     }
   else if(name == pfx + "BtnCloseAll")  { Print("XAU Grid EA | CLOSE ALL pressed");  CloseSide(-1); }
   else if(name == pfx + "BtnCloseBuy")  { Print("XAU Grid EA | CLOSE BUY pressed");  DeleteSidePendings(SD_BUY);  CloseSide(SD_BUY); }
   else if(name == pfx + "BtnCloseSell") { Print("XAU Grid EA | CLOSE SELL pressed"); DeleteSidePendings(SD_SELL); CloseSide(SD_SELL); }
   else if(name == pfx + "BtnDelPend")
     {
      // deleting only would be undone on the next tick, so new entries are paused too
      g_trading = false;
      DeleteSidePendings(-1);
      Print("XAU Grid EA | DELETE PENDING pressed - new entries paused");
     }
   else if(name == pfx + "BtnDptUp")   SetDailyTarget(g_dpt + (g_dpt >= 10 ? 5 : 1));
   else if(name == pfx + "BtnDptDn")   SetDailyTarget(g_dpt - (g_dpt > 10 ? 5 : 1));
   else if(name == pfx + "BtnDiag")
     {
      // start the diagnosis from now, e.g. after the settings were changed
      g_diagFrom  = TimeCurrent();
      g_histTotal = -1;
      UpdateHistory();
     }
   else if(name == pfx + "BtnEmergency")
     {
      g_emergency = true;
      g_trading   = false;
      DeleteSidePendings(-1);
      CloseSide(-1);
      Print("XAU Grid EA | EMERGENCY STOP pressed");
     }
   SaveState();
   Scan();
   if(ShowDashboard) RefreshPanel();
  }

//+------------------------------------------------------------------+
//| DASHBOARD                                                        |
//+------------------------------------------------------------------+
string PriceStr(double p) { return (p > 0) ? DoubleToString(p, Digits) : "-"; }
string MoneyStr(double v) { return (v >= 0 ? "+" : "-") + DoubleToString(MathAbs(v), 2); }

void BuildPanel()
  {
   if(DetailedDashboard) BuildDetailPanel();
   else                  BuildControlPanel();
  }

void RefreshPanel()
  {
   if(ObjectFind(0, pfx + "Bg") < 0) BuildPanel();
   if(DetailedDashboard) RefreshDetailPanel();
   else                  RefreshControlPanel();
  }

//--- control panel (compact) -----------------------------------------
#define CP_W      246
#define CP_BG     C'222,222,222'
#define CP_BLUE   C'0,0,255'
#define CP_RED    C'255,0,0'
#define CP_GREEN  C'0,128,0'
#define CP_PURPLE C'153,50,204'
#define CP_GREY   C'150,150,150'
#define CP_ORANGE C'255,140,0'

void CBtn(string n, string text, int x, int y, int w, int h, color bg)
  {
   Btn(n, text, x, y, w, h, bg, clrWhite, 11);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial");
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, clrWhite);
  }

void CEdt(string n, string text, int x, int y, int w, int h)
  {
   Edt(n, text, x, y, w, h);
   ObjectSetString(0, n, OBJPROP_FONT, "Arial");
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 11);
   ObjectSetInteger(0, n, OBJPROP_COLOR, C'70,70,70');
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, clrWhite);
  }

void BuildControlPanel()
  {
   ObjectsDeleteAll(0, pfx);
   int x = PanelX, y = PanelY;
   Rect(pfx + "Bg", x, y, CP_W, 410, CP_BG, clrWhite);
   Rect(pfx + "Hd", x, y, CP_W, 44, CP_BLUE, clrWhite);
   Lbl(pfx + "Title", "XAU Profit Grid", x + 42, y + 8, clrWhite, 16, "Arial");
   Lbl(pfx + "Time", "Time Terminal:", x + 8, y + 52, CP_BLUE, 11, "Arial");
   Lbl(pfx + "PB",   "Buy profit: 0",  x + 8, y + 82, CP_BLUE, 11, "Arial");
   Lbl(pfx + "PS",   "Sell profit: 0", x + 8, y + 106, CP_BLUE, 11, "Arial");

   CBtn(pfx + "BtnTB", "Trade Buy",  x + 8,   y + 138, 112, 34, CP_RED);
   CBtn(pfx + "BtnTS", "Trade Sell", x + 126, y + 138, 112, 34, CP_RED);
   CBtn(pfx + "BtnPB", "Pause Buy",  x + 8,   y + 178, 112, 34, CP_GREEN);
   CBtn(pfx + "BtnPS", "Pause Sell", x + 126, y + 178, 112, 34, CP_GREEN);

   Lbl(pfx + "LSH", "Start Hour", x + 18,  y + 220, C'110,110,110', 11, "Arial");
   Lbl(pfx + "LEH", "End Hour",   x + 142, y + 220, C'110,110,110', 11, "Arial");
   CEdt(pfx + "EdSH", "0", x + 8,   y + 244, 112, 30);
   CEdt(pfx + "EdEH", "0", x + 126, y + 244, 112, 30);

   Lbl(pfx + "LTP", "TP:", x + 10,  y + 290, C'110,110,110', 11, "Arial");
   CEdt(pfx + "EdTP", "0", x + 46,  y + 284, 74, 30);
   Lbl(pfx + "LSL", "SL:", x + 130, y + 290, C'110,110,110', 11, "Arial");
   CEdt(pfx + "EdSL", "0", x + 164, y + 284, 74, 30);

   CBtn(pfx + "BtnCloseBuy",  "Close Buy",  x + 8,   y + 326, 112, 34, CP_PURPLE);
   CBtn(pfx + "BtnCloseSell", "Close Sell", x + 126, y + 326, 112, 34, CP_PURPLE);
   CBtn(pfx + "BtnNew",       "New Series", x + 8,   y + 366, 230, 36, CP_GREEN);

   CBtn(pfx + "BtnOB", "Open Buy",  x,       y + 420, 90, 30, CP_PURPLE);
   CEdt(pfx + "EdLot", "0.01",      x + 92,  y + 420, 62, 30);
   CBtn(pfx + "BtnOS", "Open Sell", x + 156, y + 420, 90, 30, CP_PURPLE);
   Lbl(pfx + "CStat", " ", x, y + 456, clrSilver, 8, "Arial");
   SyncPanelEdits();
   ChartRedraw();
  }

void RefreshControlPanel()
  {
   ObjectSetString(0, pfx + "Time", OBJPROP_TEXT, "Time Terminal: " + TimeToString(TimeCurrent(), TIME_SECONDS));
   ObjectSetString(0, pfx + "PB", OBJPROP_TEXT, "Buy profit: "  + DoubleToString(S[SD_BUY].pnl, 2));
   ObjectSetString(0, pfx + "PS", OBJPROP_TEXT, "Sell profit: " + DoubleToString(S[SD_SELL].pnl, 2));
   // Trade: red = entries allowed, grey = switched off.  Pause: green = running, orange = paused.
   ObjectSetInteger(0, pfx + "BtnTB", OBJPROP_BGCOLOR, (g_allow[SD_BUY]  ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnTS", OBJPROP_BGCOLOR, (g_allow[SD_SELL] ? CP_RED : CP_GREY));
   ObjectSetInteger(0, pfx + "BtnPB", OBJPROP_BGCOLOR, (g_pause[SD_BUY]  ? CP_ORANGE : CP_GREEN));
   ObjectSetInteger(0, pfx + "BtnPS", OBJPROP_BGCOLOR, (g_pause[SD_SELL] ? CP_ORANGE : CP_GREEN));
   ObjectSetString(0, pfx + "BtnPB", OBJPROP_TEXT, (g_pause[SD_BUY]  ? "Resume Buy"  : "Pause Buy"));
   ObjectSetString(0, pfx + "BtnPS", OBJPROP_TEXT, (g_pause[SD_SELL] ? "Resume Sell" : "Pause Sell"));
   ObjectSetString(0, pfx + "CStat", OBJPROP_TEXT, g_status + (g_lastError == "" ? "" : "  |  " + StringSubstr(g_lastError, 0, 40)));
   ChartRedraw();
  }

//--- detailed statistics panel ---------------------------------------
void BuildDetailPanel()
  {
   ObjectsDeleteAll(0, pfx);
   int x = PanelX, y = PanelY, w = PANEL_W;
   int hRows  = ROWS * ROW_H + 12;
   int hTotal = 30 + hRows + 96 + 8;
   Rect(pfx + "Bg", x, y, w, hTotal, C_BG, C_BORDER);
   Rect(pfx + "Hd", x, y, w, 30, C_HEADER, C_BORDER);
   Lbl(pfx + "Title", "XAU BREAKOUT & PROFIT GRID", x + 10, y + 7, C_GOLD, 10, "Arial Bold");
   Lbl(pfx + "Sym", Symbol(), x + 290, y + 9, C_DIM, 8, "Arial");
   y += 30;

   string caps[ROWS] = {"Status", "Risk protection", "Balance", "Equity", "Floating P/L", "Daily realized",
                        "Drawdown now / max", "Spread", "Direction", "BUY positions", "SELL positions",
                        "BUY basket P/L", "SELL basket P/L", "Total lots", "Pending orders", "Next grid entry",
                        "Break-even", "Trailing", "Entry filter", "Session", "Last error",
                        "TODAY'S TRADES", "Trades  win / loss", "Avg win / avg loss", "Win rate needed",
                        "Full stop-loss hits", "Break-even exits", "Trailing exits", "Other closes",
                        "Losing trade life", "SL slippage / costs", "Main loss cause"
                       };
   for(int i = 0; i < ROWS; i++)
     {
      Lbl(pfx + "C" + IntegerToString(i), caps[i], x + 10,  y + 6 + i * ROW_H, C_DIM,  8, "Arial");
      Lbl(pfx + "V" + IntegerToString(i), "",      x + 128, y + 6 + i * ROW_H, C_TEXT, 8, "Arial Bold");
     }
   ObjectSetInteger(0, pfx + "C21", OBJPROP_COLOR, C_GOLD);
   // daily profit target: type a value (live chart) or use - / + (also works in the tester)
   int ty = y + 4 + 5 * ROW_H;
   Lbl(pfx + "DptCap", "target %", x + 222, ty + 2, C_DIM, 8, "Arial");
   Edt(pfx + "EdDPT", DoubleToString(g_dpt, 1), x + 272, ty, 56, 15);
   Btn(pfx + "BtnDptDn", "-", x + 331, ty, 20, 15, C_BTN, clrWhite, 8);
   Btn(pfx + "BtnDptUp", "+", x + 353, ty, 20, 15, C_BTN, clrWhite, 8);
   Btn(pfx + "BtnDiag", "RESET STATS", x + 282, y + 5 + 21 * ROW_H, 90, 15, C_BTN, C_GOLD, 7);
   y += hRows;

   Btn(pfx + "BtnStart",     "START TRADING",     x + 8,   y + 4,  180, 26, C_GREEN, clrWhite, 9);
   Btn(pfx + "BtnPause",     "PAUSE NEW ENTRIES", x + 192, y + 4,  180, 26, C_BTN,   clrWhite, 9);
   Btn(pfx + "BtnCloseAll",  "CLOSE ALL",         x + 8,   y + 34, 118, 26, C_BLUE,  clrWhite, 8);
   Btn(pfx + "BtnCloseBuy",  "CLOSE BUY",         x + 131, y + 34, 118, 26, C_BTN,   clrWhite, 8);
   Btn(pfx + "BtnCloseSell", "CLOSE SELL",        x + 254, y + 34, 118, 26, C_BTN,   clrWhite, 8);
   Btn(pfx + "BtnDelPend",   "DELETE PENDING",    x + 8,   y + 64, 180, 26, C_BTN,   C_GOLD,   8);
   Btn(pfx + "BtnEmergency", "EMERGENCY STOP",    x + 192, y + 64, 180, 26, C_RED,   clrWhite, 9);
   ChartRedraw();
  }

void Row(int i, string text, color clr)
  {
   string n = pfx + "V" + IntegerToString(i);
   ObjectSetString(0, n, OBJPROP_TEXT, (text == "" ? " " : text));
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
  }

void RefreshDetailPanel()
  {
   RefreshRates();
   double floating = S[SD_BUY].pnl + S[SD_SELL].pnl;
   double spread   = Ask - Bid;

   color stClr = C_GREEN;
   if(g_emergency || g_lock != 0) stClr = C_RED;
   else if(g_status != "TRADING") stClr = C_GOLD;
   Row(0, g_status, stClr);

   string risk = "OK";
   color  riskClr = C_GREEN;
   if(g_lock != 0) { risk = g_lockReason + (g_lock == 1 ? " (until tomorrow or START)" : " (press START)"); riskClr = C_RED; }
   else if(MaxConsecutiveLosses > 0 && g_consLosses > 0)
     { risk = "OK - loss streak " + IntegerToString(g_consLosses) + "/" + IntegerToString(MaxConsecutiveLosses); riskClr = C_GOLD; }
   Row(1, risk, riskClr);

   Row(2, DoubleToString(AccountBalance(), 2), C_TEXT);
   Row(3, DoubleToString(AccountEquity(), 2), C_TEXT);
   Row(4, MoneyStr(floating), (floating >= 0 ? C_GREEN : C_RED));
   Row(5, MoneyStr(g_dailyReal), (g_dailyReal >= 0 ? C_GREEN : C_RED));
   Row(6, StringFormat("%.2f%% / %.2f%%", g_ddNow, g_ddMax), (g_ddNow > 0.01 ? C_GOLD : C_TEXT));
   Row(7, DoubleToString(spread, Digits) + StringFormat("  (%.0f pts)", spread / Point) +
       (DistanceMode == DIST_RANGE ? "   unit " + DoubleToString(g_rangeUnit, 2) : ""),
       (SpreadOK() ? C_TEXT : C_RED));

   string dir = "FLAT";
   if(S[SD_BUY].n > 0 && S[SD_SELL].n > 0) dir = "HEDGED";
   else if(S[SD_BUY].n > 0)  dir = "BUY";
   else if(S[SD_SELL].n > 0) dir = "SELL";
   string tm = "single";
   if(TradingMode == TM_REVERSE) tm = "close & reverse";
   if(TradingMode == TM_HEDGE)   tm = "hedging";
   Row(8, dir + "  (" + tm + ")", (dir == "BUY" ? C_GREEN : (dir == "SELL" ? C_RED : C_TEXT)));

   Row(9,  StringFormat("%d / %d   %.2f lot", S[SD_BUY].n,  MaxBuyPositions,  S[SD_BUY].lots),  (S[SD_BUY].n  > 0 ? C_GREEN : C_DIM));
   Row(10, StringFormat("%d / %d   %.2f lot", S[SD_SELL].n, MaxSellPositions, S[SD_SELL].lots), (S[SD_SELL].n > 0 ? C_RED   : C_DIM));
   Row(11, MoneyStr(S[SD_BUY].pnl),  (S[SD_BUY].pnl  >= 0 ? C_GREEN : C_RED));
   Row(12, MoneyStr(S[SD_SELL].pnl), (S[SD_SELL].pnl >= 0 ? C_GREEN : C_RED));
   Row(13, StringFormat("%.2f / %.2f", S[SD_BUY].lots + S[SD_SELL].lots, MaxTotalLots), C_TEXT);

   string pd = "";
   pd += (S[SD_BUY].pend  > 0) ? "BS " + PriceStr(S[SD_BUY].pendPrice)  : "BS -";
   pd += (S[SD_SELL].pend > 0) ? "   SS " + PriceStr(S[SD_SELL].pendPrice) : "   SS -";
   Row(14, pd, C_TEXT);

   Row(15, "B " + PriceStr(NextGridPrice(SD_BUY)) + "   S " + PriceStr(NextGridPrice(SD_SELL)), C_TEXT);

   Row(16, (EnableBreakEven ? "" : "OFF  ") +
       StringFormat("B %d/%d   S %d/%d protected", S[SD_BUY].beCnt, S[SD_BUY].n, S[SD_SELL].beCnt, S[SD_SELL].n),
       C_TEXT);

   string tr = "OFF";
   if(EnableTrailingStop)
     {
      if(TrailingMode == TRAIL_BASKET)
         tr = StringFormat("basket: peak B %.2f  S %.2f", g_basketPeak[0], g_basketPeak[1]);
      else
         tr = StringFormat("%s %s: B %d  S %d trailing", (TrailingMode == TRAIL_ATR ? "ATR" : "fixed"),
                           DoubleToString(TrailDistance(), 2), S[SD_BUY].trailCnt, S[SD_SELL].trailCnt);
     }
   Row(17, tr, C_TEXT);

   string st = EnableTrendFilter ? "trend " + g_trendTxt : "OFF (no indicators used)";
   if(EnableStochasticFilter && StochasticMode != ST_DISABLED)
      st = (EnableTrendFilter ? g_trendTxt + " | " : "") + "stoch " + StringFormat("%.1f / %.1f", g_k1, g_d1) + "   allows: " + (g_stBuy ? "BUY " : "") + (g_stSell ? "SELL" : "") + ((!g_stBuy && !g_stSell) ? "none" : "");
   Row(18, st, C_TEXT);

   Row(19, g_sessionTxt, (g_sessionOK ? C_TEXT : C_GOLD));
   Row(20, (g_lastError == "" ? "-" : StringSubstr(g_lastError, 0, 44)), (g_lastError == "" ? C_DIM : C_GOLD));

   //--- today's diagnosis
   Row(21, (g_diagFrom > 0 ? "   since " + TimeToString(g_diagFrom, TIME_MINUTES) : "   since 00:00"), C_DIM);
   if(d_trades == 0)
     {
      for(int r = 22; r <= 31; r++) Row(r, "-", C_DIM);
      Row(31, "no closed trades today", C_DIM);
     }
   else
     {
      double winRate = 100.0 * d_wins / d_trades;
      double avgWin  = (d_wins > 0)   ? d_winSum / d_wins : 0;
      double avgLoss = (d_losses > 0) ? -d_lossSum / d_losses : 0;
      double need    = (avgWin + avgLoss > 0) ? 100.0 * avgLoss / (avgWin + avgLoss) : 0;
      double net     = d_winSum + d_lossSum;
      Row(22, StringFormat("%d:  %d W / %d L  (%.0f%% wins)", d_trades, d_wins, d_losses, winRate), C_TEXT);
      Row(23, StringFormat("+%.2f / -%.2f", avgWin, avgLoss), (avgWin >= avgLoss ? C_GREEN : C_RED));
      Row(24, StringFormat("%.0f%% needed, have %.0f%%", need, winRate), (winRate >= need ? C_GREEN : C_RED));
      Row(25, StringFormat("%d   (%s)", d_slN, MoneyStr(d_slSum)), (d_slN > 0 ? C_RED : C_TEXT));
      Row(26, StringFormat("%d   (%s)", d_beN, MoneyStr(d_beSum)), C_TEXT);
      Row(27, StringFormat("%d   (%s)", d_trN, MoneyStr(d_trSum)), (d_trN > 0 ? C_GREEN : C_TEXT));
      Row(28, StringFormat("%d   (%s)", d_otN, MoneyStr(d_otSum)), C_TEXT);
      Row(29, (d_losses > 0 ? StringFormat("avg %.0f sec,  %d under 1 min", d_lossLife / d_losses, d_fastLoss) : "-"), C_TEXT);
      Row(30, StringFormat("%s / %s", (d_slN > 0 ? DoubleToString(d_slipSum / d_slN, Digits) : "-"), MoneyStr(d_costs)), C_TEXT);

      string cause = "none - day is positive";
      color  cClr  = C_GREEN;
      if(net < 0)
        {
         cClr = C_RED;
         if(d_trades < 10)                                  { cause = "too few trades to judge"; cClr = C_GOLD; }
         else if(d_losses > 0 && d_fastLoss * 2 >= d_losses) cause = "whipsaw: stops hit in under 1 min";
         else if(-d_costs >= 0.3 * (-net))                   cause = "costs: commission / swap";
         else if(d_slN > 0 && d_slipSum / d_slN > 0.2 * Dst(InitialStopLoss)) cause = "slippage on stop-loss fills";
         else if((d_beN + d_trN) * 2 >= d_trades)            cause = "wins too small vs losses";
         else if(d_otN * 2 >= d_trades)                      cause = "closed by reverse / buttons / limits";
         else                                                cause = "too many full stop-loss hits";
        }
      Row(31, cause, cClr);
     }

   ObjectSetInteger(0, pfx + "BtnStart", OBJPROP_BGCOLOR, (g_trading && !g_emergency ? C_GREEN : C_BTN));
   ObjectSetInteger(0, pfx + "BtnPause", OBJPROP_BGCOLOR, (!g_trading && !g_emergency ? C_GOLD : C_BTN));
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
   ObjectSetInteger(0, n, OBJPROP_FONTSIZE, 8);
   ObjectSetInteger(0, n, OBJPROP_ALIGN, ALIGN_CENTER);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clrWhite);
   ObjectSetInteger(0, n, OBJPROP_BGCOLOR, C_SECTION);
   ObjectSetInteger(0, n, OBJPROP_BORDER_COLOR, C_BORDER);
   ObjectSetInteger(0, n, OBJPROP_READONLY, false);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, n, OBJPROP_HIDDEN, true);
   ObjectSetInteger(0, n, OBJPROP_ZORDER, 10);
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
//+------------------------------------------------------------------+
