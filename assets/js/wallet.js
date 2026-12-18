import { Wallet } from 'https://esm.sh/xahau@4.1.1';

const KEY = 'fph_visitor_seed';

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
    const addr = sessionStorage.getItem(KEY + '_addr') || undefined;
    return walletFromSecret(seed, addr);
  } catch {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY + '_addr');
    return null;
  }
}

export function saveWalletSecret(secret, classicAddress) {
  const w = walletFromSecret(secret, classicAddress);
  sessionStorage.setItem(KEY, secret);
  if (classicAddress) sessionStorage.setItem(KEY + '_addr', classicAddress);
  return w;
}

export function clearWallet() {
  sessionStorage.removeItem(KEY);
}

export function currentSeed() {
  return sessionStorage.getItem(KEY) || '';
}
