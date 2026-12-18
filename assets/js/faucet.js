/** Create a brand-new funded testnet wallet. Returns { secret, classicAddress }. */
export async function faucetCreate(faucetUrl) {
  const res = await fetch(faucetUrl, {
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
  if (!res.ok) {
    throw new Error(body?.error || body?.message || `Faucet HTTP ${res.status}`);
  }
  if (body.error) throw new Error(String(body.error));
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
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `Faucet HTTP ${res.status}`);
    err.body = body;
    throw err;
  }
  return body;
}
