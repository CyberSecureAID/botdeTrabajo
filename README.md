# 🤖 CIS v4 — DeFi Trading Dashboard

> **Cycle Identification System v4** — Full JavaScript port of the Pine Script indicator, wrapped in a professional DeFi trading dashboard. Zero backend. Zero build tools. Open the file and trade.

![Dashboard Preview](https://via.placeholder.com/1200x600/0b0e1a/01fe0a?text=CIS+v4+Dashboard)

---

## 🚀 Quick Start (Local)

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USER/cis-trading-dashboard.git
cd cis-trading-dashboard

# 2. Open directly in browser (simplest)
open index.html          # macOS
start index.html         # Windows
xdg-open index.html      # Linux

# OR serve with any static server (avoids CORS for future API calls):
npx serve .              # Node.js
python -m http.server    # Python
php -S localhost:8000    # PHP
```

No `npm install`. No `.env`. No backend. Just open `index.html`.

---

## 📁 Project Structure

```
cis-trading-dashboard/
│
├── index.html          ← Main app shell (all panels assembled here)
├── styles.css          ← Full dashboard styling (Orbitron + Share Tech Mono)
│
└── js/
    ├── engine.js       ← 🧠 Indicator engine (Pine Script → JS)
    │                        CycleEngine class: Supertrend, 6×EMA, ATR, signals
    ├── wallet.js       ← 💳 MetaMask connection + simulated wallet + balance
    ├── trading.js      ← 📋 Order management, bot runner, P&L tracking
    └── app.js          ← 🖥️ UI controller, chart renderer, event wiring
```

---

## 🧠 Indicator Engine (`js/engine.js`)

Full 1:1 port of the Pine Script indicator:

| Pine Script | JavaScript | Notes |
|---|---|---|
| `ta.atr(period)` | Wilder RMA | `useWilder: true` |
| `ta.sma(ta.tr, period)` | SMA of TR | `useWilder: false` |
| `ta.ema(close, period)` | Standard EMA | 6 EMA lines |
| Supertrend `arriba/abajo` | Ratchet bands | Exact Pine logic |
| `senialCompra / senialVenta` | `buySignal / sellSignal` | On trend flip |
| TP/SL levels | `position` object | All 5 price levels |

### Usage

```js
const engine = new CycleEngine({
  atrPeriod:  2,
  multiplier: 19.0,
  useWilder:  true,
  leverage:   10.0,
});

// Feed one candle at a time
const result = engine.update({ open, high, low, close, timestamp });

console.log(result.trendLabel);  // 'BULLISH' | 'BEARISH'
console.log(result.buySignal);   // true on trend flip to bullish
console.log(result.position);    // { side, entry, limit2, sl, tp1, tp2 }
console.log(result.emas);        // [ema50, ema80, ema110, ema160, ema320, ema700]
console.log(result.alerts);      // [ { msg, type, ts } ]

// Or batch process
const results = engine.run(historicalCandles);
```

---

## 💳 Wallet (`js/wallet.js`)

- Connects to **MetaMask** (or any EIP-1193 provider)
- Falls back to **demo wallet** if no provider is detected
- Reads ETH balance via `eth_getBalance`
- Fetches live ETH/USD price from CoinGecko (free, no API key)
- Simulated deposit/withdraw (updates local state)

```js
await Wallet.connect();
Wallet.on('connected', state => console.log(state.balance));
Wallet.simulateDeposit(1.5);
```

---

## 🤖 Bot (`js/trading.js`)

The bot runs on a `setInterval` loop, generates synthetic OHLCV candles (or you can replace with a real feed), feeds them to the engine, and auto-places orders on signals.

### Auto-execution modes

| Mode | Behavior |
|---|---|
| `auto` | Places market + limit orders automatically on every signal |
| `confirm` | Emits signals to the log but does NOT place orders |

### Order types

| Type | Description |
|---|---|
| `market` | Opens immediately at current price |
| `limit` | Activates when price reaches the specified level |
| `conditional` | Triggers after a % price move OR a time delay |

### P&L calculation

```
rawPnl = priceDiff% × size × price
levPnl = rawPnl × leverage
```

---

## 🔗 Connecting to a Real Price Feed

Replace the synthetic candle generator in `trading.js` `startBot()` with a real WebSocket:

```js
// Binance WebSocket example
const ws = new WebSocket('wss://stream.binance.com:9443/ws/ethusdt@kline_1m');
ws.onmessage = (event) => {
  const { k } = JSON.parse(event.data);
  if (!k.x) return; // only process closed candles
  Trading.feedCandle({
    open:      parseFloat(k.o),
    high:      parseFloat(k.h),
    low:       parseFloat(k.l),
    close:     parseFloat(k.c),
    timestamp: k.T,
  });
};
```

---

## 🔗 Connecting to a Smart Contract

When a signal fires, replace the simulated order with a real contract call:

```js
Trading.on('tick', async ({ result }) => {
  if (result.buySignal) {
    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer   = await provider.getSigner();
    const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
    await contract.openLong(
      ethers.parseUnits(size.toString(), 18),
      ethers.parseUnits(tp1.toString(), 8),
      ethers.parseUnits(sl.toString(), 8),
    );
  }
});
```

---

## 📤 Deploying to GitHub Pages

```bash
git init
git add .
git commit -m "feat: CIS v4 DeFi Dashboard"
git remote add origin https://github.com/YOUR_USER/cis-trading-dashboard.git
git push -u origin main

# Then in GitHub → Settings → Pages → Source: main / root
# Your dashboard will be live at:
# https://YOUR_USER.github.io/cis-trading-dashboard/
```

---

## ⚙️ Configuration Reference

| Parameter | Default | Description |
|---|---|---|
| `atrPeriod` | 2 | ATR lookback (Pine: `Periodos`) |
| `multiplier` | 19.0 | Supertrend multiplier (Pine: `Multiplicador`) |
| `useWilder` | true | Use Wilder RMA ATR vs SMA ATR |
| `leverage` | 10× | Position leverage |
| `ema1–ema6` | 50/80/110/160/320/700 | EMA periods |
| Bot `size` | 0.1 ETH | Position size per signal |
| Bot `tp1Pct` | 25% | Take Profit 1 target |
| Bot `tp2Pct` | 50% | Take Profit 2 target |
| Bot `slPct` | 50% | Stop Loss target |
| Bot `interval` | 3000ms | Tick interval |

---

## ⚠️ Disclaimer

This is a **prototype / educational tool**. It uses simulated price data and simulated order execution. Do not use real funds without thorough testing and proper smart contract audits. The authors are not responsible for any financial losses.

---

## 📄 License

MIT — use freely, build on it, credit appreciated.
