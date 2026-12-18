function parseBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

/** Pull seconds from messages like "you must wait 59 seconds before requesting again". */
export function parseFaucetWaitSeconds(message) {
  const m = String(message || '').match(/wait\s+(\d+)\s*second/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function faucetError(body, status) {
  const msg = body?.error || body?.message || (status ? `Faucet HTTP ${status}` : 'Faucet failed');
  const err = new Error(String(msg));
  err.body = body;
  err.waitSeconds = parseFaucetWaitSeconds(msg);
  return err;
}

/** Create a brand-new funded testnet wallet. Returns { secret, classicAddress }. */
export async function faucetCreate(faucetUrl) {
  const res = await fetch(faucetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
  });
  const body = parseBody(await res.text());
  if (!res.ok || body.error) throw faucetError(body, res.status);
  const acct = body.account || body;
  const secret = acct.secret || acct.seed || body.secret;
  if (!secret) throw new Error('Faucet missing secret');
  return {
    secret,
    classicAddress: acct.classicAddress || acct.address,
    body,
  };
}

/** Top up an existing classic address. */
export async function fundAddress(faucetUrl, address) {
  const res = await fetch(faucetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ destination: address }),
  });
  const body = parseBody(await res.text());
  /* Faucet often returns HTTP 200 with { error: "you must wait N seconds..." } */
  if (!res.ok || body.error) throw faucetError(body, res.status);
  return body;
}
