/**
 * app.js — Main UI controller
 * Connects engine, wallet, trading modules → DOM
 */
'use strict';

// ─── Lightweight chart using Canvas (no external dependency) ──
// We use a minimal candlestick renderer for the main chart.
// TradingView widget is loaded in the iframe for reference.
const Chart = (() => {
  let _canvas, _ctx, _candles = [], _signals = [];
  let _w, _h;
  const MAX = 120; // max candles to display

  function init(canvasId) {
    _canvas = document.getElementById(canvasId);
    if (!_canvas) return;
    _ctx = _canvas.getContext('2d');
    _resize();
    window.addEventListener('resize', _resize);
    _render();
  }

  function _resize() {
    if (!_canvas) return;
    _w = _canvas.width  = _canvas.offsetWidth;
    _h = _canvas.height = _canvas.offsetHeight;
  }

  function addCandle(c) {
    _candles.push(c);
    if (_candles.length > MAX) _candles.shift();
    _render();
  }

  function addSignal(type, price, bar) { // type: 'buy'|'sell'
    _signals.push({ type, price, bar });
    if (_signals.length > 200) _signals.shift();
  }

  function _render() {
    if (!_ctx || _candles.length < 2) return;
    const w = _w, h = _h;
    _ctx.clearRect(0, 0, w, h);

    // Background grid
    _ctx.strokeStyle = 'rgba(30,39,64,0.8)';
    _ctx.lineWidth   = 1;
    for (let i = 0; i <= 5; i++) {
      const y = (h / 5) * i;
      _ctx.beginPath(); _ctx.moveTo(0, y); _ctx.lineTo(w, y); _ctx.stroke();
    }

    const visible = _candles.slice(-MAX);
    const prices  = visible.flatMap(c => [c.high, c.low]);
    const minP    = Math.min(...prices);
    const maxP    = Math.max(...prices);
    const range   = maxP - minP || 1;
    const pad     = { top: 20, bot: 24, left: 0, right: 50 };
    const cw      = (w - pad.left - pad.right) / visible.length;
    const bodyW   = Math.max(cw * 0.6, 2);

    const yScale  = p => pad.top + ((maxP - p) / range) * (h - pad.top - pad.bot);
    const xCenter = i  => pad.left + i * cw + cw / 2;

    // Draw candles
    visible.forEach((c, i) => {
      const x   = xCenter(i);
      const yO  = yScale(c.open);
      const yC  = yScale(c.close);
      const yH  = yScale(c.high);
      const yL  = yScale(c.low);
      const bull = c.close >= c.open;
      const col  = bull ? '#01fe0a' : '#ff0202';

      // Wick
      _ctx.strokeStyle = col;
      _ctx.lineWidth   = 1;
      _ctx.beginPath(); _ctx.moveTo(x, yH); _ctx.lineTo(x, yL); _ctx.stroke();

      // Body
      _ctx.fillStyle = bull ? col : '#ff020288';
      const bodyTop  = Math.min(yO, yC);
      const bodyH    = Math.max(Math.abs(yC - yO), 1);
      _ctx.fillRect(x - bodyW/2, bodyTop, bodyW, bodyH);
    });

    // Draw signals
    const startBar = _candles.length - visible.length;
    _signals.forEach(sig => {
      const idx = sig.bar - startBar;
      if (idx < 0 || idx >= visible.length) return;
      const x = xCenter(idx);
      const y = yScale(sig.price);
      _ctx.font      = '14px monospace';
      _ctx.textAlign = 'center';
      _ctx.fillStyle = sig.type === 'buy' ? '#01fe0a' : '#ff0202';
      _ctx.fillText(sig.type === 'buy' ? '▲' : '▼', x, sig.type === 'buy' ? y + 18 : y - 8);
    });

    // Price labels (right axis)
    const steps = 5;
    _ctx.fillStyle   = '#4a5278';
    _ctx.font        = '10px Share Tech Mono, monospace';
    _ctx.textAlign   = 'right';
    for (let i = 0; i <= steps; i++) {
      const p = minP + (range / steps) * i;
      const y = yScale(p);
      _ctx.fillText(p.toFixed(2), w - 2, y + 3);
    }

    // Last price line
    if (visible.length > 0) {
      const lastC  = visible[visible.length - 1];
      const lastY  = yScale(lastC.close);
      const bull   = lastC.close >= lastC.open;
      _ctx.strokeStyle = bull ? '#01fe0a55' : '#ff020255';
      _ctx.setLineDash([4, 4]);
      _ctx.lineWidth   = 1;
      _ctx.beginPath(); _ctx.moveTo(0, lastY); _ctx.lineTo(w - pad.right, lastY); _ctx.stroke();
      _ctx.setLineDash([]);

      // Last price tag
      _ctx.fillStyle    = bull ? '#01fe0a' : '#ff0202';
      _ctx.fillRect(w - pad.right + 1, lastY - 9, pad.right - 1, 18);
      _ctx.fillStyle    = '#000';
      _ctx.textAlign    = 'center';
      _ctx.font         = '9px Share Tech Mono, monospace';
      _ctx.fillText(lastC.close.toFixed(1), w - pad.right/2, lastY + 3);
    }
  }

  return { init, addCandle, addSignal, render: _render };
})();

// ─── DOM helpers ─────────────────────────────────────────────
const $ = id => document.getElementById(id);
const fmt = (n, d=2) => isNaN(n) || n === null ? '—' : Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

// ─── App state ────────────────────────────────────────────────
let _barCount = 0;
let _lastResult = null;

// ─── Boot ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Init engine with current slider values
  const engine = new CycleEngine({
    atrPeriod:  parseInt($('cfg-atr').value),
    multiplier: parseFloat($('cfg-mult').value),
    leverage:   parseFloat($('cfg-lev').value),
  });

  Trading.init(engine, 30000);
  Chart.init('price-canvas');

  // ── Wallet events ──────────────────────────────────────────
  Wallet.on('connected',      updateWalletUI);
  Wallet.on('accountChanged', updateWalletUI);
  Wallet.on('chainChanged',   updateWalletUI);
  Wallet.on('balanceChanged', updateWalletUI);
  Wallet.on('disconnected', () => {
    $('wallet-btn').textContent   = 'Connect Wallet';
    $('wallet-status').textContent = '⚪ Disconnected';
    $('wallet-status').className  = 'status-dot';
    $('wallet-info').innerHTML    = '';
  });
  Wallet.on('log', a => addLog(a.msg, a.type));

  $('wallet-btn').addEventListener('click', async () => {
    const state = Wallet.getState();
    if (state.connected) { Wallet.disconnect(); return; }
    try { await Wallet.connect(); } catch (_) {}
  });

  // ── Deposit / Withdraw ─────────────────────────────────────
  $('deposit-btn').addEventListener('click', () => {
    const amt = parseFloat($('deposit-amount').value);
    if (!amt || amt <= 0) return;
    Wallet.simulateDeposit(amt);
    addLog(`💰 Deposited ${amt} ETH`, 'profit');
    $('deposit-amount').value = '';
  });
  $('withdraw-btn').addEventListener('click', () => {
    const amt = parseFloat($('deposit-amount').value);
    if (!amt || amt <= 0) return;
    if (Wallet.simulateWithdraw(amt)) addLog(`📤 Withdrew ${amt} ETH`, 'warn');
    $('deposit-amount').value = '';
  });

  // ── Bot controls ───────────────────────────────────────────
  $('bot-start').addEventListener('click', () => {
    if (Trading.isBotRunning()) {
      Trading.stopBot();
      $('bot-start').textContent = '▶ Start Bot';
      $('bot-start').classList.remove('active');
    } else {
      Trading.setConfig({
        tp1Pct:   parseFloat($('cfg-tp1').value),
        tp2Pct:   parseFloat($('cfg-tp2').value),
        slPct:    parseFloat($('cfg-sl').value),
        leverage: parseFloat($('cfg-lev').value),
        size:     parseFloat($('cfg-size').value),
        interval: parseInt($('cfg-interval').value),
        mode:     $('cfg-mode').value,
      });
      engine.setConfig({
        atrPeriod:  parseInt($('cfg-atr').value),
        multiplier: parseFloat($('cfg-mult').value),
        leverage:   parseFloat($('cfg-lev').value),
      });
      Trading.startBot();
      $('bot-start').textContent = '⏹ Stop Bot';
      $('bot-start').classList.add('active');
    }
  });

  $('reset-pnl').addEventListener('click', () => {
    Trading.resetPnl();
    updateOrdersUI();
    addLog('🔄 P&L and history reset', 'warn');
  });

  // ── Manual order ───────────────────────────────────────────
  $('place-order').addEventListener('click', () => {
    const type = $('order-type').value;
    const side = $('order-side').value;
    const size = parseFloat($('order-size').value);
    const price = $('order-price').value ? parseFloat($('order-price').value) : undefined;
    const triggerPct = $('order-trigger-pct').value ? parseFloat($('order-trigger-pct').value) : null;
    const triggerMs  = $('order-trigger-ms').value  ? parseFloat($('order-trigger-ms').value) * 1000 : null;
    const tp  = parseFloat($('order-tp').value)  || 25;
    const tp2 = parseFloat($('order-tp2').value) || 50;
    const sl  = parseFloat($('order-sl').value)  || 50;
    if (!size || size <= 0) { addLog('⚠️ Invalid size', 'warn'); return; }
    Trading.placeOrder(type, side, size, { price, triggerPct, triggerAfterMs: triggerMs, tp, tp2, sl });
  });

  // ── Trading events ─────────────────────────────────────────
  Trading.on('log', a => addLog(a.msg, a.type));
  Trading.on('ordersChanged', updateOrdersUI);
  Trading.on('positionClosed', ({ pnl }) => { $('total-pnl').textContent = (pnl >= 0 ? '+' : '') + fmt(pnl); $('total-pnl').className = pnl >= 0 ? 'value green' : 'value red'; });
  Trading.on('botState', ({ running }) => {
    $('bot-indicator').className = running ? 'bot-dot active' : 'bot-dot';
    $('bot-label').textContent   = running ? 'BOT RUNNING' : 'BOT IDLE';
  });
  Trading.on('tick', ({ result, price }) => {
    _lastResult = result;
    _barCount++;
    Chart.addCandle({ open: result.close * 0.999, high: result.high, low: result.low, close: result.close, timestamp: result.ts });
    if (result.buySignal)  { Chart.addSignal('buy',  result.close, _barCount); }
    if (result.sellSignal) { Chart.addSignal('sell', result.close, _barCount); }
    updateTickerUI(result, price);
    updatePositionPanel(result.position);
  });
  Trading.on('botTick', ({ candle }) => {
    // chart already updated via 'tick' event
  });

  // ── Order type UI toggle ───────────────────────────────────
  $('order-type').addEventListener('change', e => {
    const t = e.target.value;
    $('order-price-row').style.display     = t !== 'market' ? 'flex' : 'none';
    $('order-trigger-row').style.display   = t === 'conditional' ? 'flex' : 'none';
    $('order-trigger-ms-row').style.display = t === 'conditional' ? 'flex' : 'none';
  });

  // ── Tab switching ──────────────────────────────────────────
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      $(target).classList.add('active');
    });
  });

  // ── Slider live labels ─────────────────────────────────────
  ['cfg-atr','cfg-mult','cfg-lev','cfg-tp1','cfg-tp2','cfg-sl','cfg-size','cfg-interval'].forEach(id => {
    const el = $(id);
    if (!el) return;
    const lbl = $(id + '-val');
    if (lbl) {
      el.addEventListener('input', () => { lbl.textContent = el.value; });
    }
  });

  // ── Fetch ETH price once ───────────────────────────────────
  Wallet.fetchEthPrice().then(() => updateWalletUI(Wallet.getState())).catch(() => {});

  addLog('🚀 Cycle Identification System v4 loaded', 'info');
  addLog('🔌 Connect wallet and start the bot to begin', 'info');
});

// ─── UI update functions ──────────────────────────────────────
function updateWalletUI(state) {
  if (!state || !state.connected) return;
  $('wallet-btn').textContent     = state.shortAccount ?? 'Connected';
  $('wallet-status').textContent  = '🟢 ' + state.chainName;
  $('wallet-status').className    = 'status-dot connected';
  $('wallet-info').textContent    = state.shortAccount ?? '';
  $('wallet-balance').textContent = fmt(state.balance, 4) + ' ETH';
  $('wallet-usd').textContent     = '≈ $' + fmt(state.balanceUsd, 2);
  $('wallet-price').textContent   = '$' + fmt(state.ethPrice, 2) + ' / ETH';
}

function updateTickerUI(result, price) {
  $('ticker-price').textContent  = fmt(price, 4);
  $('ticker-trend').textContent  = result.trendLabel;
  $('ticker-trend').className    = 'ticker-val ' + (result.trend === 1 ? 'green' : 'red');
  $('ticker-atr').textContent    = fmt(result.atr, 4);
  const emas = result.emas;
  $('ema-50').textContent  = fmt(emas[0], 2);
  $('ema-80').textContent  = fmt(emas[1], 2);
  $('ema-160').textContent = fmt(emas[3], 2);
  $('ema-320').textContent = fmt(emas[4], 2);
  $('bar-count').textContent = _barCount;
}

function updatePositionPanel(pos) {
  const panel = $('position-panel');
  if (pos.side === 'NONE') {
    panel.innerHTML = '<div class="no-pos">⚠️ No active engine position</div>';
    return;
  }
  const isBull = pos.side === 'LONG';
  panel.innerHTML = `
    <div class="pos-header ${isBull?'bull':'bear'}">${isBull?'🟢':'🔴'} ${pos.side}</div>
    <div class="pos-row"><span>Entry</span><span class="yellow">${fmt(pos.entry,4)}</span></div>
    <div class="pos-row"><span>Limit 2</span><span class="cyan">${fmt(pos.limit2,4)}</span></div>
    <div class="pos-row"><span>Stop Loss</span><span class="red">${fmt(pos.sl,4)}</span></div>
    <div class="pos-row"><span>TP1</span><span class="green">${fmt(pos.tp1,4)} ${pos.tp1Hit?'✓':''}</span></div>
    <div class="pos-row"><span>TP2</span><span class="green">${fmt(pos.tp2,4)}</span></div>
    <div class="pos-row"><span>Limit Active</span><span>${pos.limitActive?'<span class="green">YES</span>':'—'}</span></div>
  `;
}

function updateOrdersUI() {
  const orders = Trading.getOrders();
  const active = Trading.getActive();
  const pnl    = Trading.getPnl();

  // Active orders
  const activeBody = $('active-orders-body');
  if (activeBody) {
    activeBody.innerHTML = active.length === 0
      ? '<tr><td colspan="7" class="empty-row">No active orders</td></tr>'
      : active.map(o => `
        <tr>
          <td>#${o.id}</td>
          <td>${o.type}</td>
          <td class="${o.side==='long'?'green':'red'}">${o.side.toUpperCase()}</td>
          <td>${fmt(o.entryPrice,4)}</td>
          <td>${fmt(o.size,4)}</td>
          <td><span class="badge ${o.status}">${o.status}</span></td>
          <td><button class="close-btn" onclick="Trading.closeOrderManually(${o.id})">×</button></td>
        </tr>`).join('');
  }

  // History
  const histBody = $('history-body');
  if (histBody) {
    const closed = orders.filter(o => o.status !== 'open' && o.status !== 'pending').slice(0, 50);
    histBody.innerHTML = closed.length === 0
      ? '<tr><td colspan="6" class="empty-row">No history yet</td></tr>'
      : closed.map(o => `
        <tr>
          <td>#${o.id}</td>
          <td class="${o.side==='long'?'green':'red'}">${o.side.toUpperCase()}</td>
          <td>${fmt(o.entryPrice,4)}</td>
          <td><span class="badge ${o.status}">${o.status}</span></td>
          <td class="${(o.pnl??0)>=0?'green':'red'}">${o.pnl!==null?(((o.pnl>=0?'+':'')+fmt(o.pnl,2)+' USD')):'—'}</td>
          <td>${o.source}</td>
        </tr>`).join('');
  }

  // Stats
  const winOrders = orders.filter(o => o.pnl !== null && o.pnl > 0);
  const loseOrders = orders.filter(o => o.pnl !== null && o.pnl < 0);
  const total = winOrders.length + loseOrders.length;
  if ($('stat-wins'))   $('stat-wins').textContent   = winOrders.length;
  if ($('stat-losses')) $('stat-losses').textContent = loseOrders.length;
  if ($('stat-wr'))     $('stat-wr').textContent     = total > 0 ? Math.round(winOrders.length/total*100) + '%' : '—';
  if ($('total-pnl'))  {
    $('total-pnl').textContent = (pnl >= 0 ? '+' : '') + fmt(pnl, 2) + ' USD';
    $('total-pnl').className   = 'value ' + (pnl >= 0 ? 'green' : 'red');
  }
}

// ─── Log ─────────────────────────────────────────────────────
function addLog(msg, type = 'info') {
  const log  = $('bot-log');
  if (!log) return;
  const time = new Date().toTimeString().slice(0, 8);
  const div  = document.createElement('div');
  div.className = 'log-entry ' + type;
  div.textContent = `[${time}] ${msg}`;
  log.prepend(div);
  // Keep log bounded
  while (log.children.length > 200) log.removeChild(log.lastChild);
}
