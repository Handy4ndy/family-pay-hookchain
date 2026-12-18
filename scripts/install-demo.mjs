/**
 * Maintainer only: one faucet create (rate limit), then Payment-distribute
 * to Husband / Wife / Tax / Child1 / Child2, install Hooks, write PUBLIC
 * config/demo-accounts.json (addresses + hashes only).
 *
 * Seeds are NEVER written inside this repo. They go to:
 *   %USERPROFILE%\.family-pay-hookchain\demo-accounts.local.json
 * or SEEDS_OUT env path. Keep that file off git and off GitHub Pages.
 *
 * Visitors only mint/fund their own wallet on the Pages UI.
 *
 *   cd scripts && npm install && node install-demo.mjs
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Client, Wallet, decodeAccountID } from 'xahau';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NETWORK_ID = 21338;
const WSS = 'wss://xahau-test.net';
const FAUCET = 'https://xahau-test.net/accounts';
const HOOK_ON_PAYMENT =
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBFFFFE';
const HOOK_ON_CRON =
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFFFFFFFFFFFFFBFFFFF';
const HOOK_CAN_EMIT_CRON =
  'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBDFFFFFFFFFFFFFFFFFFBFFFFF';
/* asfDepositAuth=9; asfTshCollect=11 (Xahau Hooks) */
const ASF_TSH_COLLECT = 11;
/* Enough to activate + SetHook fees + emit float */
const ACTIVATE_DROPS = '50000000'; // 50 XAH
const HUSBAND_EXTRA_DROPS = '200000000'; // 200 XAH working float

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function seedsOutPath() {
  if (process.env.SEEDS_OUT) return path.resolve(process.env.SEEDS_OUT);
  return path.join(os.homedir(), '.family-pay-hookchain', 'demo-accounts.local.json');
}

function fileHash(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  return crypto
    .createHash('sha512')
    .update(buf)
    .digest()
    .subarray(0, 32)
    .toString('hex')
    .toUpperCase();
}

function wasmHex(rel) {
  return fs.readFileSync(path.join(ROOT, rel)).toString('hex').toUpperCase();
}

function accountHex(classic) {
  return Buffer.from(decodeAccountID(classic)).toString('hex').toUpperCase();
}

function param(name, valueHex) {
  return {
    HookParameter: {
      HookParameterName: Buffer.from(name).toString('hex').toUpperCase(),
      HookParameterValue: valueHex,
    },
  };
}

function randomNs() {
  return crypto.randomBytes(32).toString('hex').toUpperCase();
}

function walletFromFaucetSecret(secret, classicAddress) {
  for (const algo of ['ecdsa-secp256k1', 'ed25519', undefined]) {
    try {
      const w = algo
        ? Wallet.fromSeed(secret, { algorithm: algo })
        : Wallet.fromSeed(secret);
      if (!classicAddress || w.classicAddress === classicAddress) return w;
    } catch {
      /* next */
    }
  }
  throw new Error(`Could not decode faucet secret for ${classicAddress || 'wallet'}`);
}

async function faucetCreate() {
  const res = await fetch(FAUCET, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Faucet failed ${res.status}: ${text}`);
  const body = JSON.parse(text);
  if (body.error) throw new Error(String(body.error));
  const acct = body.account || body;
  const secret = acct.secret || acct.seed || body.secret;
  const classic = acct.classicAddress || acct.address;
  if (!secret) throw new Error('Faucet missing secret');
  return walletFromFaucetSecret(secret, classic);
}

async function waitAccount(client, address, label, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      await client.request({
        command: 'account_info',
        account: address,
        ledger_index: 'validated',
      });
      console.log('active', label, address);
      return;
    } catch {
      await sleep(1500);
    }
  }
  throw new Error(`Account never activated: ${label} ${address}`);
}

async function submitWait(client, wallet, tx) {
  tx.NetworkID = NETWORK_ID;
  const prepared = await client.autofill(tx);
  const signed = wallet.sign(prepared);
  const result = await client.submitAndWait(signed.tx_blob);
  const code = result.result.meta?.TransactionResult;
  if (code !== 'tesSUCCESS') {
    throw new Error(
      `${tx.TransactionType} failed: ${code}\n${JSON.stringify(result.result, null, 2)}`
    );
  }
  return result;
}

async function pay(client, from, to, drops, label) {
  console.log('pay', label, drops, '->', to.classicAddress);
  await submitWait(client, from, {
    TransactionType: 'Payment',
    Account: from.classicAddress,
    Destination: to.classicAddress,
    Amount: String(drops),
  });
  await waitAccount(client, to.classicAddress, label);
}

async function main() {
  const client = new Client(WSS);
  await client.connect();
  console.log('connected', WSS);

  console.log('faucet create once (bank)...');
  let bank;
  let lastErr;
  for (let i = 0; i < 10; i++) {
    try {
      bank = await faucetCreate();
      break;
    } catch (e) {
      lastErr = e;
      console.log('faucet retry', i, e.message);
      await sleep(5000);
    }
  }
  if (!bank) throw lastErr || new Error('faucet create failed');
  await waitAccount(client, bank.classicAddress, 'bank');

  const wallets = {
    husband: Wallet.generate(),
    wife: Wallet.generate(),
    tax: Wallet.generate(),
    child1: Wallet.generate(),
    child2: Wallet.generate(),
  };

  console.log('distribute from bank (no more faucet creates)...');
  await pay(client, bank, wallets.husband, HUSBAND_EXTRA_DROPS, 'husband');
  await pay(client, bank, wallets.wife, ACTIVATE_DROPS, 'wife');
  await pay(client, bank, wallets.tax, ACTIVATE_DROPS, 'tax');
  await pay(client, bank, wallets.child1, ACTIVATE_DROPS, 'child1');
  await pay(client, bank, wallets.child2, ACTIVATE_DROPS, 'child2');

  const hsWasm = 'hooks/HusbandSplit/HusbandSplit.wasm';
  const wsWasm = 'hooks/WifeSplit/WifeSplit.wasm';
  const acWasm = 'hooks/AutoClaim/AutoClaim.wasm';

  console.log('SetHook HusbandSplit...');
  await submitWait(client, wallets.husband, {
    TransactionType: 'SetHook',
    Account: wallets.husband.classicAddress,
    Fee: '5000000',
    Hooks: [
      {
        Hook: {
          CreateCode: wasmHex(hsWasm),
          HookOn: HOOK_ON_PAYMENT,
          HookCanEmit: HOOK_ON_PAYMENT,
          HookNamespace: randomNs(),
          Flags: 1,
          HookApiVersion: 0,
          HookParameters: [
            param('TAX', accountHex(wallets.tax.classicAddress)),
            param('WIFE', accountHex(wallets.wife.classicAddress)),
          ],
        },
      },
    ],
  });

  console.log('SetHook WifeSplit...');
  await submitWait(client, wallets.wife, {
    TransactionType: 'SetHook',
    Account: wallets.wife.classicAddress,
    Fee: '5000000',
    Hooks: [
      {
        Hook: {
          CreateCode: wasmHex(wsWasm),
          HookOn: HOOK_ON_PAYMENT,
          HookCanEmit: HOOK_ON_PAYMENT,
          HookNamespace: randomNs(),
          Flags: 1,
          HookApiVersion: 0,
          HookParameters: [
            param('HUSB', accountHex(wallets.husband.classicAddress)),
            param('C1', accountHex(wallets.child1.classicAddress)),
            param('C2', accountHex(wallets.child2.classicAddress)),
          ],
        },
      },
    ],
  });

  for (const r of ['child1', 'child2']) {
    console.log('asfTshCollect + AutoClaim', r);
    await submitWait(client, wallets[r], {
      TransactionType: 'AccountSet',
      Account: wallets[r].classicAddress,
      SetFlag: ASF_TSH_COLLECT,
    });
    await submitWait(client, wallets[r], {
      TransactionType: 'SetHook',
      Account: wallets[r].classicAddress,
      Fee: '5000000',
      Hooks: [
        {
          Hook: {
            CreateCode: wasmHex(acWasm),
            HookOn: HOOK_ON_CRON,
            HookCanEmit: HOOK_CAN_EMIT_CRON,
            HookNamespace: randomNs(),
            Flags: 5,
            HookApiVersion: 0,
          },
        },
      ],
    });
  }

  const publicCfg = {
    networkId: NETWORK_ID,
    wss: WSS,
    explorerTx: 'https://test.xahauexplorer.com/explorer/',
    faucet: FAUCET,
    ready: true,
    installedAt: new Date().toISOString(),
    accounts: {
      husband: {
        address: wallets.husband.classicAddress,
        hookHash: fileHash(hsWasm),
        role: 'HusbandSplit',
      },
      wife: {
        address: wallets.wife.classicAddress,
        hookHash: fileHash(wsWasm),
        role: 'WifeSplit',
      },
      tax: { address: wallets.tax.classicAddress, role: 'Tax (passive)' },
      child1: {
        address: wallets.child1.classicAddress,
        hookHash: fileHash(acWasm),
        role: 'AutoClaim',
      },
      child2: {
        address: wallets.child2.classicAddress,
        hookHash: fileHash(acWasm),
        role: 'AutoClaim',
      },
    },
    hooks: {
      HusbandSplit: { wasm: hsWasm, hash: fileHash(hsWasm) },
      WifeSplit: { wasm: wsWasm, hash: fileHash(wsWasm) },
      AutoClaim: { wasm: acWasm, hash: fileHash(acWasm) },
    },
    hookOnPayment: HOOK_ON_PAYMENT,
    note: 'Public addresses only. Hookchain seeds are not in this repo.',
  };

  const seedBag = {
    networkId: NETWORK_ID,
    installedAt: publicCfg.installedAt,
    bank: { address: bank.classicAddress, seed: bank.seed },
    seeds: {
      husband: wallets.husband.seed,
      wife: wallets.wife.seed,
      tax: wallets.tax.seed,
      child1: wallets.child1.seed,
      child2: wallets.child2.seed,
    },
    accounts: publicCfg.accounts,
  };

  const out = seedsOutPath();
  const resolvedOut = path.resolve(out);
  const rootPrefix = ROOT.endsWith(path.sep) ? ROOT : ROOT + path.sep;
  if (resolvedOut.startsWith(rootPrefix) || resolvedOut === ROOT) {
    throw new Error(
      'Refusing to write seeds inside the repo. Unset SEEDS_OUT or point it outside the project.'
    );
  }

  fs.writeFileSync(
    path.join(ROOT, 'config', 'demo-accounts.json'),
    JSON.stringify(publicCfg, null, 2) + '\n'
  );

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(seedBag, null, 2) + '\n');

  console.log('wrote config/demo-accounts.json (public, no seeds)');
  console.log('wrote seeds OUTSIDE repo:', out);
  console.log('husband', wallets.husband.classicAddress);
  await client.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
