/**
 * trading.js — Order management & bot runner module
 * Handles manual orders, bot auto-execution, P&L tracking.
 */
'use strict';

const Trading = (() => {
  // ── State ─────────────────────────────────────────────────────
  let _orders   = [];       // all historical orders
  let _active   = [];       // currently open positions
  let _pnl      = 0;        // cumulative realized P&L (USD)
  let _botRunning = false;
  let _botInterval = null;
  let _engine   = null;     // CycleEngine instance
  let _listeners = {};
  let _candles  = [];       // price feed buffer
  let _lastPrice = 0;
  let _botConfig = {
    tp1Pct: 25,
    tp2Pct: 50,
    slPct:  50,
    leverage: 10,
    size:   0.1,            // position size in ETH
    interval: 5000,         // ms between bot ticks
    mode:   'auto',         // 'auto' | 'confirm'
  };

  let _orderId = 1;

  // ── Event system ─────────────────────────────────────────────
  function on(ev, cb) {
    if (!_listeners[ev]) _listeners[ev] = [];
    _listeners[ev].push(cb);
  }
  function emit(ev, data) { (_listeners[ev] || []).forEach(cb => cb(data)); }

  // ── Init with engine and first price ─────────────────────────
  function init(engine, initialPrice) {
    _engine    = engine;
    _lastPrice = initialPrice ?? 30000;
  }

  // ── Candle feed ───────────────────────────────────────────────
  function feedCandle(candle) {
    _candles.push(candle);
    _lastPrice = candle.close;

    if (!_engine) return;
    const result = _engine.update(candle);

    // Emit all engine alerts to the log
    result.alerts.forEach(a => {
      emit('log', { msg: a.msg, type: a.type, ts: a.ts });
    });

    // Check open positions against new price
    _checkActivePositions(candle.close);

    emit('tick', { result, price: candle.close, active: [..._active], pnl: _pnl });
    return result;
  }

  // ── Place a manual order ──────────────────────────────────────
  /**
   * @param {'market'|'limit'|'conditional'} type
   * @param {'long'|'short'} side
   * @param {number} size  — size in base currency
   * @param {object} params — { price?, triggerPct?, triggerAfterMs?, tp, sl }
   */
  function placeOrder(type, side, size, params = {}) {
    const price  = params.price ?? _lastPrice;
    const tp1Pct = params.tp ?? _botConfig.tp1Pct;
    const slPct  = params.sl ?? _botConfig.slPct;
    const tp2Pct = params.tp2 ?? _botConfig.tp2Pct;

    const tp1 = side === 'long' ? price * (1 + tp1Pct/100) : price * (1 - tp1Pct/100);
    const tp2 = side === 'long' ? price * (1 + tp2Pct/100): price * (1 - tp2Pct/100);
    const sl  = side === 'long' ? price * (1 - slPct/100)  : price * (1 + slPct/100);

    const order = {
      id:        _orderId++,
      type,
      side,
      size:      parseFloat(size),
      entryPrice: price,
      tp1, tp2, sl,
      status:    type === 'market' ? 'open' : 'pending',
      openedAt:  Date.now(),
      closedAt:  null,
      pnl:       null,
      source:    'manual',
      triggerPct: params.triggerPct ?? null,
      triggerAfterMs: params.triggerAfterMs ?? null,
      triggerSetAt: params.triggerAfterMs ? Date.now() : null,
      tp1Hit:    false,
    };

    _orders.unshift(order);
    if (order.status === 'open') _active.unshift(order);

    emit('orderPlaced', order);
    emit('log', { msg: `📋 ${type.toUpperCase()} ${side.toUpperCase()} placed @ ${price.toFixed(2)} · size: ${size}`, type: 'info' });
    emit('ordersChanged', { orders: _orders, active: _active });
    return order;
  }

  // ── Check all open positions against current price ────────────
  function _checkActivePositions(price) {
    const toClose = [];
    _active.forEach(order => {
      // Conditional time-trigger
      if (order.type === 'conditional' && order.triggerAfterMs && order.status === 'pending') {
        if (Date.now() - order.triggerSetAt >= order.triggerAfterMs) {
          order.status = 'open';
          emit('log', { msg: `⏰ Conditional order #${order.id} triggered by time`, type: 'warn' });
        }
      }
      // Conditional pct-trigger
      if (order.type === 'conditional' && order.triggerPct && order.status === 'pending') {
        const change = ((price - order.entryPrice) / order.entryPrice) * 100;
        const triggered = order.side === 'long' ? change <= -order.triggerPct : change >= order.triggerPct;
        if (triggered) {
          order.status = 'open';
          order.entryPrice = price;
          emit('log', { msg: `📉 Conditional order #${order.id} triggered at ${price.toFixed(2)}`, type: 'warn' });
        }
      }

      if (order.status !== 'open') return;

      // TP1 partial
      if (!order.tp1Hit) {
        const tp1Hit = order.side === 'long' ? price >= order.tp1 : price <= order.tp1;
        if (tp1Hit) {
          order.tp1Hit = true;
          emit('log', { msg: `🎯 TP1 hit on #${order.id} @ ${price.toFixed(2)}`, type: 'profit' });
        }
      }

      // TP2 full close
      const tp2Hit = order.side === 'long' ? price >= order.tp2 : price <= order.tp2;
      if (tp2Hit) { toClose.push({ order, reason: 'TP2', closePrice: price }); return; }

      // SL
      const slHit = order.side === 'long' ? price <= order.sl : price >= order.sl;
      if (slHit) { toClose.push({ order, reason: 'SL', closePrice: price }); }
    });

    toClose.forEach(({ order, reason, closePrice }) => _closePosition(order, reason, closePrice));
  }

  // ── Close a position ──────────────────────────────────────────
  function _closePosition(order, reason, closePrice) {
    const diff = order.side === 'long'
      ? (closePrice - order.entryPrice) / order.entryPrice
      : (order.entryPrice - closePrice) / order.entryPrice;

    const rawPnl    = diff * order.size * closePrice;
    const levPnl    = rawPnl * _botConfig.leverage;
    order.pnl       = parseFloat(levPnl.toFixed(4));
    order.status    = reason === 'SL' ? 'stopped' : 'closed';
    order.closedAt  = Date.now();
    _pnl           += order.pnl;

    _active = _active.filter(o => o.id !== order.id);
    emit('log', { msg: `${reason==='SL'?'🛑':'✅'} #${order.id} closed (${reason}) @ ${closePrice.toFixed(2)} · PnL: ${order.pnl >= 0?'+':''}${order.pnl.toFixed(2)} USD`, type: reason === 'SL' ? 'loss' : 'profit' });
    emit('positionClosed', { order, pnl: _pnl });
    emit('ordersChanged', { orders: _orders, active: _active });
  }

  function closeOrderManually(id) {
    const order = _active.find(o => o.id === id);
    if (!order) return;
    _closePosition(order, 'Manual', _lastPrice);
  }

  // ── Bot ───────────────────────────────────────────────────────
  function startBot(config = {}) {
    if (_botRunning) return;
    Object.assign(_botConfig, config);
    _botRunning = true;

    let price = _lastPrice || 30000;
    const vol = 0.015; // 1.5% volatility per tick

    _botInterval = setInterval(() => {
      // Generate synthetic candle
      const open    = price;
      const change  = (Math.random() - 0.489) * vol * price;
      price        += change;
      const close   = price;
      const high    = Math.max(open, close) * (1 + Math.random() * 0.003);
      const low     = Math.min(open, close) * (1 - Math.random() * 0.003);
      const candle  = { open, high, low, close, timestamp: Date.now() };

      const result = feedCandle(candle);
      if (!result) return;

      // Auto-place orders on signals
      if (_botConfig.mode === 'auto') {
        if (result.buySignal) {
          placeOrder('market', 'long', _botConfig.size, {
            tp: _botConfig.tp1Pct, tp2: _botConfig.tp2Pct, sl: _botConfig.slPct,
          });
          placeOrder('limit', 'long', _botConfig.size * 0.5, {
            price: close * 0.975, tp: _botConfig.tp1Pct, tp2: _botConfig.tp2Pct, sl: _botConfig.slPct,
          });
        }
        if (result.sellSignal) {
          placeOrder('market', 'short', _botConfig.size, {
            tp: _botConfig.tp1Pct, tp2: _botConfig.tp2Pct, sl: _botConfig.slPct,
          });
          placeOrder('limit', 'short', _botConfig.size * 0.5, {
            price: close * 1.025, tp: _botConfig.tp1Pct, tp2: _botConfig.tp2Pct, sl: _botConfig.slPct,
          });
        }
      }

      emit('botTick', { candle, result });
    }, _botConfig.interval);

    emit('log', { msg: '🤖 Bot started — interval: ' + _botConfig.interval + 'ms', type: 'info' });
    emit('botState', { running: true });
  }

  function stopBot() {
    if (!_botRunning) return;
    clearInterval(_botInterval);
    _botRunning = false;
    emit('log', { msg: '⏹ Bot stopped', type: 'warn' });
    emit('botState', { running: false });
  }

  function isBotRunning() { return _botRunning; }
  function getOrders()    { return [..._orders]; }
  function getActive()    { return [..._active]; }
  function getPnl()       { return _pnl; }
  function getLastPrice() { return _lastPrice; }
  function getConfig()    { return { ..._botConfig }; }
  function setConfig(patch) { Object.assign(_botConfig, patch); }
  function resetPnl()     { _pnl = 0; _orders = []; _active = []; emit('ordersChanged', { orders: [], active: [] }); }

  return {
    init, feedCandle, placeOrder, closeOrderManually,
    startBot, stopBot, isBotRunning,
    getOrders, getActive, getPnl, getLastPrice, getConfig, setConfig, resetPnl,
    on, emit,
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Trading; }
else { window.Trading = Trading; }
