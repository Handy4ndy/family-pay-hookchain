import { Wallet } from './xahau.js';

const KEY = 'fph_visitor_seed';
const KEY_ADDR = 'fph_visitor_addr';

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
  const seed = sessionStorage.getItem(KEY);
  if (!seed) return null;
  try {
    const addr = sessionStorage.getItem(KEY_ADDR) || undefined;
    return walletFromSecret(seed, addr);
  } catch {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY_ADDR);
    return null;
  }
}

export function saveWalletSecret(secret, classicAddress) {
  const w = walletFromSecret(secret, classicAddress);
  sessionStorage.setItem(KEY, secret);
  if (classicAddress) sessionStorage.setItem(KEY_ADDR, classicAddress);
  return w;
}

export function clearWallet() {
  sessionStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY_ADDR);
}

export function currentSeed() {
  return sessionStorage.getItem(KEY) || '';
}
