/**
 * wallet.js — MetaMask / EVM wallet connection module
 * Handles connect, account change, network detection, and balance.
 */
'use strict';

const Wallet = (() => {
  let _account  = null;
  let _chainId  = null;
  let _balance  = 0;       // ETH balance (simulated if no provider)
  let _usdPrice = 3500;    // ETH price stub (updated via free API)
  let _listeners = {};

  // Supported chains
  const CHAINS = {
    '0x1':     'Ethereum Mainnet',
    '0x38':    'BNB Chain',
    '0x89':    'Polygon',
    '0xa4b1':  'Arbitrum One',
    '0xa':     'Optimism',
    '0x2105':  'Base',
    '0x13881': 'Mumbai Testnet',
  };

  // ── Event system ─────────────────────────────────────────────
  function on(event, cb) {
    if (!_listeners[event]) _listeners[event] = [];
    _listeners[event].push(cb);
  }
  function emit(event, data) {
    (_listeners[event] || []).forEach(cb => cb(data));
  }

  // ── Connect wallet ────────────────────────────────────────────
  async function connect() {
    if (typeof window.ethereum === 'undefined') {
      // Simulate wallet for demo purposes
      return _simulateWallet();
    }
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      _account = accounts[0];
      _chainId  = await window.ethereum.request({ method: 'eth_chainId' });
      await _fetchBalance();
      _attachProviderListeners();
      emit('connected', getState());
      return getState();
    } catch (err) {
      emit('error', err.message);
      throw err;
    }
  }

  // ── Simulated wallet (no MetaMask) ────────────────────────────
  function _simulateWallet() {
    _account = '0xDEMO...4E2f';
    _chainId  = '0x1';
    _balance  = 2.4187;
    emit('connected', getState());
    emit('log', { msg: '🔮 Demo wallet connected (MetaMask not detected)', type: 'warn' });
    return getState();
  }

  // ── Disconnect ────────────────────────────────────────────────
  function disconnect() {
    _account = null;
    _balance = 0;
    emit('disconnected', {});
  }

  // ── Fetch ETH balance ─────────────────────────────────────────
  async function _fetchBalance() {
    if (!window.ethereum || !_account) return;
    try {
      const hex = await window.ethereum.request({
        method: 'eth_getBalance',
        params: [_account, 'latest'],
      });
      _balance = parseInt(hex, 16) / 1e18;
    } catch (_) {
      _balance = 0;
    }
  }

  // ── Provider event listeners ──────────────────────────────────
  function _attachProviderListeners() {
    window.ethereum.on('accountsChanged', async (accounts) => {
      _account = accounts[0] ?? null;
      if (_account) {
        await _fetchBalance();
        emit('accountChanged', getState());
      } else {
        disconnect();
      }
    });
    window.ethereum.on('chainChanged', (chainId) => {
      _chainId = chainId;
      emit('chainChanged', getState());
    });
  }

  // ── Fetch ETH price from free CoinGecko API ──────────────────
  async function fetchEthPrice() {
    try {
      const res  = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd');
      const data = await res.json();
      _usdPrice  = data?.ethereum?.usd ?? _usdPrice;
    } catch (_) { /* fallback to last known price */ }
    return _usdPrice;
  }

  // ── Public state snapshot ─────────────────────────────────────
  function getState() {
    return {
      connected:    !!_account,
      account:      _account,
      shortAccount: _account ? _account.slice(0, 6) + '…' + _account.slice(-4) : null,
      chainId:      _chainId,
      chainName:    CHAINS[_chainId] ?? ('Chain ' + _chainId),
      balance:      _balance,
      balanceUsd:   (_balance * _usdPrice).toFixed(2),
      ethPrice:     _usdPrice,
    };
  }

  // ── Simulate a deposit (updates local balance) ────────────────
  function simulateDeposit(amount) {
    _balance += parseFloat(amount) || 0;
    emit('balanceChanged', getState());
  }

  // ── Simulate a withdraw ───────────────────────────────────────
  function simulateWithdraw(amount) {
    const amt = parseFloat(amount) || 0;
    if (amt > _balance) { emit('error', 'Insufficient balance'); return false; }
    _balance -= amt;
    emit('balanceChanged', getState());
    return true;
  }

  return { connect, disconnect, on, emit, getState, fetchEthPrice, simulateDeposit, simulateWithdraw };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Wallet; }
else { window.Wallet = Wallet; }
