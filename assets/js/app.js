import {
  dropsToXah,
  floorPct,
  loadConfig,
  shortAddr,
  xahToDrops,
} from './config.js';
import { faucetCreate, fundAddress } from './faucet.js';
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

function setStatus(msg, kind = '') {
  const el = $('status');
  el.textContent = msg || '';
  el.className = `status ${kind}`.trim();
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
    a.textContent = 'View on explorer';
    div.appendChild(a);
  }
  list.prepend(div);
}

function updatePreview() {
  const drops = xahToDrops(amountXah);
  const tax = floorPct(drops, 20);
  const wife = floorPct(drops, 60);
  const keep = drops - tax - wife;
  const kid = floorPct(wife, 20);
  const wifeKeep = wife - kid - kid;

  $('prev-tax').textContent = `${dropsToXah(tax)} XAH`;
  $('prev-wife').textContent = `${dropsToXah(wife)} XAH`;
  $('prev-keep').textContent = `${dropsToXah(keep)} XAH`;
  $('prev-kids').textContent = `${dropsToXah(kid)} + ${dropsToXah(kid)} XAH`;
  $('prev-wife-keep').textContent = `${dropsToXah(wifeKeep)} XAH`;

  const dust = tax === 0n || wife === 0n || kid === 0n;
  $('dust-hint').classList.toggle('hidden', !dust);
}

function syncWalletUi() {
  $('addr').textContent = wallet.classicAddress;
  $('seed').textContent = currentSeed();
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
  cfg = await loadConfig();
  const ready = Boolean(cfg.ready && cfg.accounts?.husband?.address);
  $('not-ready').classList.toggle('hidden', ready);
  $('play-controls').classList.toggle('hidden', !ready);

  if (cfg.accounts?.husband?.address) {
    $('demo-husband').textContent = shortAddr(cfg.accounts.husband.address);
    $('demo-husband').title = cfg.accounts.husband.address;
  }

  wallet = loadWalletIfAny();
  if (wallet) syncWalletUi();
  else {
    $('addr').textContent = 'Tap Fund faucet to mint a testnet wallet';
    $('balance').textContent = '-';
  }
  resetFlow();
  setAmount(5);

  watcher = new FlowWatcher({
    cfg,
    onTick: pushTick,
    onStatus: setStatus,
  });

  try {
    await watcher.connect();
    $('net-badge').textContent = `Network ${cfg.networkId}`;
    $('net-badge').classList.add('live');
    if (wallet) await refreshBalance();
  } catch (e) {
    setStatus(`Could not connect to ${cfg.wss}: ${e.message}`, 'err');
  }

  $('btn-new').addEventListener('click', async () => {
    clearWallet();
    wallet = null;
    $('addr').textContent = 'Tap Fund faucet to mint a testnet wallet';
    $('balance').textContent = '-';
    $('seed-wrap').classList.add('hidden');
    setStatus('Cleared. Fund faucet will mint a fresh wallet.', 'ok');
  });

  $('btn-seed').addEventListener('click', () => {
    if (!wallet) {
      setStatus('Fund a wallet first.', 'warn');
      return;
    }
    $('seed-wrap').classList.toggle('hidden');
    syncWalletUi();
  });

  $('btn-fund').addEventListener('click', async () => {
    setStatus('Asking testnet faucet...', 'warn');
    $('btn-fund').disabled = true;
    try {
      if (!wallet) {
        const created = await faucetCreate(cfg.faucet);
        wallet = saveWalletSecret(created.secret, created.classicAddress);
        syncWalletUi();
        setStatus('New faucet wallet minted. Refreshing balance...', 'ok');
      } else {
        await fundAddress(cfg.faucet, wallet.classicAddress);
        setStatus('Top-up sent. Waiting a moment for balance...', 'ok');
      }
      for (const ms of [1500, 3000, 6000, 10000]) {
        setTimeout(refreshBalance, ms);
      }
    } catch (e) {
      setStatus(
        `Faucet failed (${e.message}). Rate limit or CORS can bite from Pages. Wait and retry.`,
        'err'
      );
    } finally {
      $('btn-fund').disabled = false;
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
      setStatus('Fund a faucet wallet first.', 'warn');
      return;
    }
    const drops = xahToDrops(amountXah);
    if (drops <= 0n) {
      setStatus('Enter a positive XAH amount.', 'err');
      return;
    }
    if (floorPct(drops, 20) === 0n) {
      setStatus('Amount is dust for this demo (20% floors to 0). Try at least 0.000005 XAH, ideally 1+ XAH.', 'warn');
      return;
    }

    resetFlow();
    setNode('you', { amountText: `${dropsToXah(drops)} XAH`, state: 'active' });
    setStatus('Submitting payment...', 'warn');
    $('btn-pay').disabled = true;

    try {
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
        setStatus('Payment submitted. Watching the river...', 'ok');
      }
      await refreshBalance();
    } catch (e) {
      setStatus(`Pay failed: ${e.message}`, 'err');
    } finally {
      $('btn-pay').disabled = false;
    }
  });
}

init().catch((e) => {
  console.error(e);
  setStatus(e.message, 'err');
});
