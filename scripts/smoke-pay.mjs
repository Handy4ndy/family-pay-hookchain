/**
 * Smoke: pay Husband from a fresh faucet wallet and wait for split hops.
 * Requires config/demo-accounts.json with ready=true.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Client, Wallet } from 'xahau';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const cfg = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config', 'demo-accounts.json'), 'utf8')
);

if (!cfg.ready || !cfg.accounts?.husband?.address) {
  console.error('demo-accounts.json is not ready. Run install-demo.mjs first.');
  process.exit(1);
}

const NETWORK_ID = cfg.networkId || 21338;
const DROPS = 5_000_000n; // 5 XAH
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function floorPct(drops, pct) {
  return (drops * BigInt(pct)) / 100n;
}

function walletFromFaucetSecret(secret, classicAddress) {
  for (const algo of ['ecdsa-secp256k1', 'ed25519', undefined]) {
    try {
      const w = algo ? Wallet.fromSeed(secret, { algorithm: algo }) : Wallet.fromSeed(secret);
      if (!classicAddress || w.classicAddress === classicAddress) return w;
    } catch {
      /* next */
    }
  }
  throw new Error(`Could not decode faucet secret for ${classicAddress || 'wallet'}`);
}

async function faucetCreate() {
  let lastErr;
  for (let i = 0; i < 12; i++) {
    try {
      const res = await fetch(cfg.faucet, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
      });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = { raw: text };
      }
      if (!res.ok || body.error) {
        const msg = String(body.error || body.message || text);
        const wait = msg.match(/wait (\d+)/i);
        const ms = wait ? (Number(wait[1]) + 2) * 1000 : 8000;
        console.log('faucet wait', msg.slice(0, 80));
        await sleep(ms);
        lastErr = new Error(msg);
        continue;
      }
      const acct = body.account || body;
      const secret = acct.secret || acct.seed || body.secret;
      const classic = acct.classicAddress || acct.address;
      if (!secret) throw new Error('faucet missing secret');
      return walletFromFaucetSecret(secret, classic);
    } catch (e) {
      lastErr = e;
      await sleep(5000);
    }
  }
  throw lastErr || new Error('faucet create failed');
}

async function waitAccount(client, address) {
  for (let i = 0; i < 40; i++) {
    try {
      await client.request({
        command: 'account_info',
        account: address,
        ledger_index: 'validated',
      });
      return;
    } catch {
      await sleep(1500);
    }
  }
  throw new Error('visitor never activated');
}

async function main() {
  const client = new Client(cfg.wss);
  await client.connect();

  const visitor = await faucetCreate();
  console.log('visitor', visitor.classicAddress);
  await waitAccount(client, visitor.classicAddress);

  const husband = cfg.accounts.husband.address;
  const wife = cfg.accounts.wife.address;
  const tax = cfg.accounts.tax.address;
  const c1 = cfg.accounts.child1.address;
  const c2 = cfg.accounts.child2.address;

  const taxAmt = floorPct(DROPS, 20);
  const wifeAmt = floorPct(DROPS, 60);
  const kidAmt = floorPct(wifeAmt, 20);

  const seen = { inbound: false, tax: false, wife: false, kid1: false, kid2: false };

  await client.request({
    command: 'subscribe',
    accounts: [husband, wife, tax, c1, c2, visitor.classicAddress],
  });

  client.on('transaction', (ev) => {
    const tx = ev.transaction || ev.tx_json;
    if (!tx || tx.TransactionType !== 'Payment') return;
    if (ev.engine_result && ev.engine_result !== 'tesSUCCESS') return;
    const amt = BigInt(typeof tx.Amount === 'string' ? tx.Amount : '0');
    if (tx.Account === visitor.classicAddress && tx.Destination === husband) {
      seen.inbound = true;
      console.log('hop inbound', amt.toString());
    }
    if (tx.Account === husband && tx.Destination === tax && amt === taxAmt) {
      seen.tax = true;
      console.log('hop tax', amt.toString());
    }
    if (tx.Account === husband && tx.Destination === wife && amt === wifeAmt) {
      seen.wife = true;
      console.log('hop wife', amt.toString());
    }
    if (tx.Account === wife && tx.Destination === c1 && amt === kidAmt) {
      seen.kid1 = true;
      console.log('hop kid1', amt.toString());
    }
    if (tx.Account === wife && tx.Destination === c2 && amt === kidAmt) {
      seen.kid2 = true;
      console.log('hop kid2', amt.toString());
    }
  });

  const prepared = await client.autofill({
    TransactionType: 'Payment',
    Account: visitor.classicAddress,
    Destination: husband,
    Amount: DROPS.toString(),
    NetworkID: NETWORK_ID,
  });
  const signed = visitor.sign(prepared);
  const result = await client.submitAndWait(signed.tx_blob);
  console.log('pay result', result.result.meta?.TransactionResult, result.result.hash);

  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (seen.inbound && seen.tax && seen.wife && seen.kid1 && seen.kid2) break;
    await sleep(500);
  }

  console.log('seen', seen);
  const ok = Object.values(seen).every(Boolean);
  await client.disconnect();
  if (!ok) {
    console.error('SMOKE FAIL');
    process.exit(1);
  }
  console.log('SMOKE OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
