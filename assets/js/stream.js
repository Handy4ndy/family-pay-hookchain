import { Client } from 'https://esm.sh/xahau@4.1.1';
import { dropsToXah, explorerUrl, floorPct, shortAddr } from './config.js';
import { celebrate, lightEdge, setNode } from './flow.js';

export class FlowWatcher {
  constructor({ cfg, onTick, onStatus }) {
    this.cfg = cfg;
    this.onTick = onTick;
    this.onStatus = onStatus;
    this.client = null;
    this.active = null;
    this._handler = null;
  }

  async connect() {
    if (this.client?.isConnected()) return this.client;
    this.client = new Client(this.cfg.wss);
    await this.client.connect();
    return this.client;
  }

  async getBalance(address) {
    await this.connect();
    try {
      const info = await this.client.request({
        command: 'account_info',
        account: address,
        ledger_index: 'validated',
      });
      return BigInt(info.result.account_data.Balance);
    } catch {
      return 0n;
    }
  }

  stopWatch() {
    if (this.client && this._handler) {
      this.client.off('transaction', this._handler);
    }
    this._handler = null;
    this.active = null;
  }

  async watchPayment({ visitor, amountDrops }) {
    this.stopWatch();
    await this.connect();

    const a = this.cfg.accounts;
    const taxAmt = floorPct(amountDrops, 20);
    const wifeAmt = floorPct(amountDrops, 60);
    const kidAmt = floorPct(wifeAmt, 20);

    const seen = {
      inbound: false,
      tax: false,
      wife: false,
      kid1: false,
      kid2: false,
    };

    this.active = { visitor, amountDrops, taxAmt, wifeAmt, kidAmt, seen };

    const accounts = [
      visitor,
      a.husband.address,
      a.wife.address,
      a.tax.address,
      a.child1.address,
      a.child2.address,
    ].filter(Boolean);

    await this.client.request({ command: 'subscribe', accounts });

    this._handler = (ev) => this._onTx(ev);
    this.client.on('transaction', this._handler);

    // Soft timeout messaging
    this._timeout = setTimeout(() => {
      if (!this.active) return;
      const left = Object.entries(seen)
        .filter(([, v]) => !v)
        .map(([k]) => k);
      if (left.length) {
        this.onStatus?.(
          `Still waiting on: ${left.join(', ')}. Testnet can lag. Try a larger amount if this was dust.`,
          'warn'
        );
      }
    }, 20000);

    return { taxAmt, wifeAmt, kidAmt, seen };
  }

  _onTx(ev) {
    const run = this.active;
    if (!run) return;
    const tx = ev.transaction || ev.tx_json;
    if (!tx || tx.TransactionType !== 'Payment') return;
    const eng = ev.engine_result || ev.meta?.TransactionResult;
    if (eng && eng !== 'tesSUCCESS') return;
    if (typeof tx.Amount !== 'string') return;

    const amt = BigInt(tx.Amount);
    const hash = ev.hash || tx.hash || '';
    const a = this.cfg.accounts;

    const tick = (title, detail) => {
      this.onTick?.({
        title,
        detail,
        hash,
        href: hash ? explorerUrl(this.cfg, hash) : null,
      });
    };

    if (
      !run.seen.inbound &&
      tx.Account === run.visitor &&
      tx.Destination === a.husband.address
    ) {
      run.seen.inbound = true;
      setNode('you', { amountText: `${dropsToXah(amt)} XAH`, state: 'done' });
      setNode('husband', { amountText: `${dropsToXah(amt)} XAH in`, state: 'active' });
      lightEdge('you-husband');
      tick('Payment received', `You paid ${dropsToXah(amt)} XAH to Husband (${shortAddr(a.husband.address)})`);
      this.onStatus?.('Inbound landed. Waiting for HusbandSplit emits...', 'ok');
    }

    if (
      !run.seen.tax &&
      tx.Account === a.husband.address &&
      tx.Destination === a.tax.address &&
      amt === run.taxAmt
    ) {
      run.seen.tax = true;
      setNode('tax', { amountText: `${dropsToXah(amt)} XAH`, state: 'done' });
      lightEdge('husband-tax');
      tick('Tax cut', `HusbandSplit sent 20% (${dropsToXah(amt)} XAH) to Tax`);
    }

    if (
      !run.seen.wife &&
      tx.Account === a.husband.address &&
      tx.Destination === a.wife.address &&
      amt === run.wifeAmt
    ) {
      run.seen.wife = true;
      setNode('wife', { amountText: `${dropsToXah(amt)} XAH`, state: 'done' });
      setNode('keep', {
        amountText: `${dropsToXah(run.amountDrops - run.taxAmt - run.wifeAmt)} XAH`,
        state: 'done',
      });
      setNode('husband', { state: 'done' });
      lightEdge('husband-wife');
      tick('Partner share', `HusbandSplit sent 60% (${dropsToXah(amt)} XAH) to Wife`);
      this.onStatus?.('Wife received her share. Waiting for kids...', 'ok');
    }

    if (
      !run.seen.kid1 &&
      tx.Account === a.wife.address &&
      tx.Destination === a.child1.address &&
      amt === run.kidAmt
    ) {
      run.seen.kid1 = true;
      setNode('child1', { amountText: `${dropsToXah(amt)} XAH`, state: 'done' });
      lightEdge('wife-kids');
      tick('Child 1 savings', `WifeSplit sent 20% of her cut (${dropsToXah(amt)} XAH)`);
    }

    if (
      !run.seen.kid2 &&
      tx.Account === a.wife.address &&
      tx.Destination === a.child2.address &&
      amt === run.kidAmt
    ) {
      run.seen.kid2 = true;
      setNode('child2', { amountText: `${dropsToXah(amt)} XAH`, state: 'done' });
      setNode('wifeKeep', {
        amountText: `${dropsToXah(run.wifeAmt - run.kidAmt - run.kidAmt)} XAH`,
        state: 'done',
      });
      tick('Child 2 savings', `WifeSplit sent 20% of her cut (${dropsToXah(amt)} XAH)`);
    }

    if (Object.values(run.seen).every(Boolean)) {
      clearTimeout(this._timeout);
      this.onStatus?.('Full chain complete. Kids keep AutoClaim for Balance Adjustment over time.', 'ok');
      celebrate();
      this.stopWatch();
    }
  }

  async pay({ wallet, destination, amountDrops, networkId }) {
    await this.connect();
    const prepared = await this.client.autofill({
      TransactionType: 'Payment',
      Account: wallet.classicAddress,
      Destination: destination,
      Amount: amountDrops.toString(),
      NetworkID: networkId,
    });
    const signed = wallet.sign(prepared);
    const result = await this.client.submitAndWait(signed.tx_blob);
    return result;
  }
}
