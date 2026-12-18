/** Browser bundle shim (assets/vendor/xahau-latest-min.js -> window.xahau). */
const X = window.xahau;
if (!X?.Client || !X?.Wallet) {
  throw new Error('xahau browser bundle missing. Check assets/vendor/xahau-latest-min.js');
}

export const Client = X.Client;
export const Wallet = X.Wallet;
