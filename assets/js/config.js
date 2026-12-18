export async function loadConfig() {
  const res = await fetch('./config/demo-accounts.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load demo-accounts.json');
  return res.json();
}

export function floorPct(drops, pct) {
  return (BigInt(drops) * BigInt(pct)) / 100n;
}

export function dropsToXah(drops) {
  const d = BigInt(drops);
  const whole = d / 1000000n;
  const frac = (d % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export function xahToDrops(xah) {
  const n = Number(xah);
  if (!Number.isFinite(n) || n <= 0) return 0n;
  return BigInt(Math.floor(n * 1_000_000));
}

export function shortAddr(a) {
  if (!a || a.length < 12) return a || '';
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

export function explorerUrl(cfg, hash) {
  const base = cfg.explorerTx || 'https://test.xahauexplorer.com/explorer/';
  return `${base}${hash}`;
}
