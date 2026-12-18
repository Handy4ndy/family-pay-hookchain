# Family Pay Hookchain

**Experimental educational demo for Xahau testnet only (NetworkID 21338).**

Not a tax, payroll, custody, or accounting product. Do not install these Hooks on mainnet. Do not reuse demo keys with real funds.

Live demo: [handy4ndy.github.io/family-pay-hookchain](https://handy4ndy.github.io/family-pay-hookchain/)

## The story

You get paid for work. That payment can be any amount of native XAH.

1. **Tax** takes **20%** into an accountant-managed account
2. **Partner (Wife)** receives **60%**
3. **You (Husband)** keep the remainder (**about 20%**)
4. When Wife is paid **from Husband**, she sends **20% of what she received** to each of two child savings accounts
5. Wife keeps the rest of her cut (**about 60% of her receipt**)
6. Each child account runs **AutoClaim** so Xahau Balance Adjustment can accrue over time

## Hookchain (who does what)

```
Visitor --P--> Husband (HusbandSplit)
                 |-- floor(P * 20%) --> Tax
                 |-- floor(P * 60%) --> Wife (WifeSplit)
                 +-- remainder      stays with Husband

Wife (only if otxn Account == Husband)
  |-- floor(W * 20%) --> Child1 (AutoClaim)
  |-- floor(W * 20%) --> Child2 (AutoClaim)
  +-- remainder      stays with Wife
```

| Account | Hook | Role |
|---------|------|------|
| Husband | [HusbandSplit](hooks/HusbandSplit/) | Split inbound XAH to Tax + Wife |
| Wife | [WifeSplit](hooks/WifeSplit/) | Husband-gated split to Child1 + Child2 |
| Tax | none | Passive receive |
| Child1 / Child2 | [AutoClaim](hooks/AutoClaim/) | Cron Balance Adjustment claim + re-arm |

### HusbandSplit

- Fires on inbound native XAH Payment
- Params: `TAX`, `WIFE` (AccountIDs)
- Emits two Payments, remainder stays
- Dust: if either share floors to 0, skip both emits
- Non-XAH inbound: accept without split

### WifeSplit

- Fires on inbound native XAH Payment **only when** `sfAccount` equals param `HUSB`
- Params: `HUSB`, `C1`, `C2`
- Emits 20% to each child, remainder stays
- Payments from anyone else: accept, no emit
- Dust: if either child share floors to 0, skip both emits

### AutoClaim (kids)

- Cron-only Balance Adjustment claim into the child account
- Then re-arms `CronSet` for the next window
- Vendored from HandyHooks AutoClaim for this demo

## Example (P = 10 XAH)

| Hop | Amount |
|-----|--------|
| Tax | 2 |
| Wife in | 6 |
| Husband keep | 2 |
| Child1 | 1.2 |
| Child2 | 1.2 |
| Wife keep | 3.6 |

Amounts use integer floor math on drops. Remainders stay with the emitter.

## Live demo behaviour

The public page talks to `wss://xahau-test.net`. Visitors mint a faucet wallet, pay the Husband invoice, and watch the Payment Flow light up as each hop lands. Results are listed chronologically. Explorer links use [XRPLWin Xahau testnet](https://xahau-testnet.xrplwin.com/).

Demo account addresses (public, no seeds) live in [`config/demo-accounts.json`](config/demo-accounts.json).

## Disclaimer

See [docs/DISCLAIMER.md](docs/DISCLAIMER.md). Short version: testnet toy only. Not financial or tax advice.

## Source layout

```
hooks/HusbandSplit   TAX + WIFE emit splitter
hooks/WifeSplit      Husband-gated C1 + C2 splitter
hooks/AutoClaim      Child savings Balance Adjustment
assets/              Live demo UI
config/              Public demo addresses + hashes
scripts/             Maintainer install + smoke (optional)
docs/                Disclaimer + maintainer notes
```

## Hook hashes (this tree)

| Hook | SHA512Half |
|------|------------|
| HusbandSplit | `3FEB8A5523744CAC26D38184BBD22F3341123A175C05FA4A8F603DFA92D4364F` |
| WifeSplit | `63DACB2A8B85584421A1885D5203797E91C828F480E0E1E6D70EF97F32A1793A` |
| AutoClaim | `D36C9CED3FA5B81FDBD7D50F5434D1252B92E38ED28A47F16663E143B250BD02` |

Rebuild after source changes. Hashes will change.

## Prior art

- XahauHooks101 Emit_Native multi native emit patterns
- HandyHooks AutoClaim (Balance Adjustment Cron)

## Maintainer notes

Deploy, faucet bank distribution, and smoke steps are in [docs/MAINTAINER.md](docs/MAINTAINER.md).

## License

MIT for this demo packaging. Respect upstream AutoClaim attribution (Ekiserrepe / HandyHooks README).
