import { Wallet } from './xahau.js';

const KEY = 'fph_visitor_seed';
const KEY_ADDR = 'fph_visitor_addr';

function storeGet(key) {
  try {
    return localStorage.getItem(key) || sessionStorage.getItem(key) || null;
  } catch {
    return null;
  }
}

function storeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / quota */
  }
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function storeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function walletFromSecret(secret, classicAddress) {
  for (const algo of ['ecdsa-secp256k1', 'ed25519', undefined]) {
    try {
      const w = algo ? Wallet.fromSeed(secret, { algorithm: algo }) : Wallet.fromSeed(secret);
      if (!classicAddress || w.classicAddress === classicAddress) return w;
    } catch {
      /* next */
    }
  }
  throw new Error('Bad faucet seed');
}

export function loadWalletIfAny() {
  const seed = storeGet(KEY);
  if (!seed) return null;
  try {
    const addr = storeGet(KEY_ADDR) || undefined;
    const w = walletFromSecret(seed, addr);
    /* Migrate any session-only wallet into localStorage for return visits */
    storeSet(KEY, seed);
    if (addr || w.classicAddress) storeSet(KEY_ADDR, addr || w.classicAddress);
    return w;
  } catch {
    storeRemove(KEY);
    storeRemove(KEY_ADDR);
    return null;
  }
}

export function saveWalletSecret(secret, classicAddress) {
  const w = walletFromSecret(secret, classicAddress);
  storeSet(KEY, secret);
  storeSet(KEY_ADDR, classicAddress || w.classicAddress);
  return w;
}

export function clearWallet() {
  storeRemove(KEY);
  storeRemove(KEY_ADDR);
}

export function currentSeed() {
  return storeGet(KEY) || '';
}
