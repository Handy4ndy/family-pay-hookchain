import {
  dropsToXah,
  floorPct,
  loadConfig,
  shortAddr,
  xahToDrops,
} from './config.js';
import { faucetCreate, fundAddress, parseFaucetWaitSeconds } from './faucet.js';
import { resetFlow, setNode } from './flow.js';
import { FlowWatcher } from './stream.js';
import {
  clearWallet,
  currentSeed,
  loadWalletIfAny,
  saveWalletSecret,
} from './wallet.js';

const $ = (id) => document.getElementById(id);

let cfg = null;
let wallet = null;
let watcher = null;
let amountXah = 5;
let ready = false;
let lastStatus = 'Ready for a payment';
let faucetCooldownTimer = null;
let faucetCooldownUntil = 0;

function hopCountLabel() {
  const n = $('ticker-list')?.children.length || 0;
  if (n === 0) return 'No hops yet';
  return n === 1 ? '1 hop' : `${n} hops`;
}

function syncResultsStatusLine() {
  const el = $('results-status');
  if (!el) return;
  const expanded = $('btn-results')?.getAttribute('aria-expanded') === 'true';
  if (expanded) {
    el.textContent = hopCountLabel();
    return;
  }
  /* Collapsed: always show the latest live status */
  el.textContent = lastStatus || 'Ready for a payment';
  el.title = lastStatus || '';
}

function setStatus(msg, kind = '') {
  /* Payment / chain status lives on the Results bar only */
  const text = (msg || '').trim();
  if (text) lastStatus = text;
  syncResultsStatusLine();
}

function setFaucetStatus(msg, kind = '') {
  const el = $('faucet-status');
  if (!el) return;
  const text = (msg || '').trim();
  el.textContent = text;
  el.className = `status faucet-status ${kind}`.trim();
}

function setResultsExpanded(open) {
  const panel = $('results-panel');
  const body = $('results-body');
  const btn = $('btn-results');
  if (!panel || !body || !btn) return;
  panel.classList.toggle('is-collapsed', !open);
  body.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  document.body.classList.toggle('results-open', open);
  syncResultsStatusLine();
}

function clearTicks() {
  const list = $('ticker-list');
  const empty = $('ticker-empty');
  if (list) list.innerHTML = '';
  if (empty) {
    empty.classList.remove('hidden');
    empty.textContent = 'First payment lands at the top. Later hops stack below.';
  }
  setResultsExpanded(false);
}

function pushTick({ title, detail, href }) {
  const list = $('ticker-list');
  const empty = $('ticker-empty');
  if (empty) empty.classList.add('hidden');
  const div = document.createElement('div');
  div.className = 'tick';
  div.innerHTML = `<div class="title"></div><div class="detail"></div>`;
  div.querySelector('.title').textContent = title;
  div.querySelector('.detail').textContent = detail;
  if (href) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'View on XRPLWin';
    div.appendChild(a);
  }
  /* Chronological: first hop at top, later hops below */
  list.appendChild(div);
  /* Collapsed bar follows each hop as it lands */
  if (title) {
    lastStatus = detail ? `${title}: ${detail}` : title;
  }
  syncResultsStatusLine();
}

function updatePreview() {
  const drops = xahToDrops(amountXah);
  const tax = floorPct(drops, 20);
  const wife = floorPct(drops, 60);
  const keep = drops - tax - wife;
  const kid = floorPct(wife, 20);
  const wifeKeep = wife - kid - kid;

  $('prev-tax').textContent = `${dropsToXah(tax)}`;
  $('prev-wife').textContent = `${dropsToXah(wife)}`;
  $('prev-keep').textContent = `${dropsToXah(keep)}`;
  $('prev-kids').textContent = `${dropsToXah(kid)}`;
  $('prev-wife-keep').textContent = `${dropsToXah(wifeKeep)}`;

  const setNote = (id, text) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  setNote('note-tax', `${dropsToXah(tax)} XAH`);
  setNote('note-wife', `${dropsToXah(wife)} XAH`);
  setNote('note-keep', `${dropsToXah(keep)} XAH`);
  setNote('note-wife-in', `${dropsToXah(wife)} XAH`);
  setNote('note-kid', `${dropsToXah(kid)} XAH`);
  setNote('note-wife-keep', `${dropsToXah(wifeKeep)} XAH`);

  const dust = tax === 0n || wife === 0n || kid === 0n;
  $('dust-hint').classList.toggle('hidden', !dust);
}

function clearFaucetCooldown() {
  if (faucetCooldownTimer) {
    clearInterval(faucetCooldownTimer);
    faucetCooldownTimer = null;
  }
  faucetCooldownUntil = 0;
}

function startFaucetCooldown(seconds) {
  const secs = Math.max(1, Math.ceil(Number(seconds) || 0));
  clearFaucetCooldown();
  faucetCooldownUntil = Date.now() + secs * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((faucetCooldownUntil - Date.now()) / 1000));
    const btn = $('btn-fund');
    if (!btn) return;
    if (left <= 0) {
      clearFaucetCooldown();
      syncWalletUi();
      setFaucetStatus('Faucet cooldown finished. You can fund again.', 'ok');
      return;
    }
    btn.disabled = true;
    btn.textContent = `Faucet wait ${left}s`;
    setFaucetStatus(`Faucet rate limit. Try again in ${left}s.`, 'warn');
  };
  tick();
  faucetCooldownTimer = setInterval(tick, 250);
}

function syncWalletUi() {
  const cooling = faucetCooldownUntil > Date.now();
  if (!wallet) {
    $('addr').textContent = 'No visitor wallet yet';
    $('balance').textContent = '-';
    if (!cooling) {
      $('btn-fund').textContent = '1. Get wallet + fund';
      $('btn-fund').disabled = false;
    }
    $('btn-pay').disabled = true;
    return;
  }
  $('addr').textContent = wallet.classicAddress;
  $('seed').textContent = currentSeed();
  if (!cooling) {
    $('btn-fund').textContent = 'Top up faucet';
    $('btn-fund').disabled = false;
  }
  $('btn-pay').disabled = !ready;
}

async function refreshBalance() {
  if (!watcher || !wallet) return;
  try {
    const bal = await watcher.getBalance(wallet.classicAddress);
    $('balance').textContent = `${dropsToXah(bal)} XAH`;
  } catch {
    $('balance').textContent = '-';
  }
}

function setAmount(xah) {
  amountXah = xah;
  $('amount').value = String(xah);
  document.querySelectorAll('.chip').forEach((c) => {
    c.classList.toggle('active', Number(c.dataset.amt) === xah);
  });
  updatePreview();
}

async function init() {
  try {
    cfg = await loadConfig();
  } catch (e) {
    setFaucetStatus(`Config load failed: ${e.message}`, 'err');
    setStatus(`Config load failed: ${e.message}`, 'err');
    $('net-badge').textContent = 'Config error';
    throw e;
  }

  ready = Boolean(cfg.ready && cfg.accounts?.husband?.address);
  $('not-ready').classList.toggle('hidden', ready);
  $('play-controls').classList.toggle('hidden', !ready);

  if (cfg.accounts?.husband?.address) {
    $('demo-husband').textContent = shortAddr(cfg.accounts.husband.address);
    $('demo-husband').title = cfg.accounts.husband.address;
  }

  wallet = loadWalletIfAny();
  syncWalletUi();
  resetFlow();
  setAmount(5);
  setResultsExpanded(false);
  syncResultsStatusLine();

  $('btn-results')?.addEventListener('click', () => {
    const open = $('btn-results').getAttribute('aria-expanded') !== 'true';
    setResultsExpanded(open);
  });

  watcher = new FlowWatcher({
    cfg,
    onTick: pushTick,
    onStatus: setStatus,
  });

  try {
    await watcher.connect();
    $('net-badge').textContent = `Live testnet ${cfg.networkId}`;
    $('net-badge').classList.add('live');
    setStatus(
      wallet
        ? 'Connected to xahau-test.net. Ready to pay.'
        : 'Connected to xahau-test.net. Tap Get wallet + fund to start.',
      'ok'
    );
    setFaucetStatus(
      wallet ? 'Faucet wallet ready. Top up if you need more XAH.' : 'Tap Get wallet + fund to mint a testnet wallet.',
      'ok'
    );
    if (wallet) await refreshBalance();
  } catch (e) {
    $('net-badge').textContent = 'Offline';
    setStatus(`Could not connect to ${cfg.wss}: ${e.message}`, 'err');
    setFaucetStatus(`Could not connect to ${cfg.wss}: ${e.message}`, 'err');
  }

  $('btn-new').addEventListener('click', async () => {
    clearWallet();
    wallet = null;
    $('seed-wrap').classList.add('hidden');
    syncWalletUi();
    setFaucetStatus('Wallet cleared. Tap Get wallet + fund for a fresh faucet account.', 'ok');
  });

  $('btn-seed').addEventListener('click', () => {
    if (!wallet) {
      setFaucetStatus('Get a wallet first.', 'warn');
      return;
    }
    $('seed-wrap').classList.toggle('hidden');
    syncWalletUi();
  });

  $('btn-fund').addEventListener('click', async () => {
    if (faucetCooldownUntil > Date.now()) return;
    setFaucetStatus('Talking to testnet faucet...', 'warn');
    $('btn-fund').disabled = true;
    try {
      if (!wallet) {
        const created = await faucetCreate(cfg.faucet);
        wallet = saveWalletSecret(created.secret, created.classicAddress);
        syncWalletUi();
        setFaucetStatus('Visitor wallet created and funded. Waiting for balance...', 'ok');
      } else {
        await fundAddress(cfg.faucet, wallet.classicAddress);
        setFaucetStatus('Top-up sent. Waiting for balance...', 'ok');
      }
      for (const ms of [1500, 3000, 6000, 10000]) {
        setTimeout(refreshBalance, ms);
      }
    } catch (e) {
      const wait =
        e.waitSeconds ||
        parseFaucetWaitSeconds(e.message) ||
        parseFaucetWaitSeconds(e.body?.error);
      if (wait) {
        startFaucetCooldown(wait);
      } else {
        setFaucetStatus(`Faucet failed (${e.message}).`, 'err');
        syncWalletUi();
      }
      return;
    } finally {
      if (!(faucetCooldownUntil > Date.now())) {
        $('btn-fund').disabled = false;
        syncWalletUi();
      }
    }
  });

  document.querySelectorAll('.chip').forEach((c) => {
    c.addEventListener('click', () => setAmount(Number(c.dataset.amt)));
  });

  $('amount').addEventListener('input', () => {
    const v = Number($('amount').value);
    if (Number.isFinite(v) && v > 0) {
      amountXah = v;
      document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      updatePreview();
    }
  });

  $('btn-pay').addEventListener('click', async () => {
    if (!ready) return;
    if (!wallet) {
      setFaucetStatus('Get a wallet first (step 1).', 'warn');
      return;
    }
    const drops = xahToDrops(amountXah);
    if (drops <= 0n) {
      setFaucetStatus('Enter a positive XAH amount.', 'err');
      return;
    }
    if (floorPct(drops, 20) === 0n) {
      setFaucetStatus('Amount is dust for this demo. Try 1 XAH or more.', 'warn');
      return;
    }

    resetFlow();
    clearTicks();
    setNode('you', { amountText: `${dropsToXah(drops)} XAH`, state: 'active' });
    setStatus('Submitting payment...', 'warn');
    $('btn-pay').disabled = true;

    try {
      if (!watcher.client?.isConnected()) await watcher.connect();
      await watcher.watchPayment({
        visitor: wallet.classicAddress,
        amountDrops: drops,
      });
      const result = await watcher.pay({
        wallet,
        destination: cfg.accounts.husband.address,
        amountDrops: drops,
        networkId: cfg.networkId,
      });
      const code = result.result.meta?.TransactionResult;
      const hash = result.result.hash;
      if (code !== 'tesSUCCESS') {
        setStatus(`Payment engine result: ${code}`, 'err');
      } else {
        pushTick({
          title: 'Invoice paid',
          detail: `Submitted ${dropsToXah(drops)} XAH to Husband`,
          href: hash ? `${cfg.explorerTx}${hash}` : null,
        });
        setStatus('Payment submitted. Watching the payment flow...', 'ok');
      }
      await refreshBalance();
    } catch (e) {
      setStatus(`Pay failed: ${e.message}`, 'err');
    } finally {
      $('btn-pay').disabled = false;
      syncWalletUi();
    }
  });
}

init().catch((e) => {
  console.error(e);
  const el = document.getElementById('status');
  if (el) {
    el.textContent = e.message || String(e);
    el.className = 'status err';
  }
  const badge = document.getElementById('net-badge');
  if (badge) badge.textContent = 'Boot failed';
});
