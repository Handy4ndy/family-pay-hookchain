# Family Pay Hookchain

**Experimental educational demo for Xahau testnet only (NetworkID 21338).**

Not a tax, payroll, custody, or accounting product. Do not install these Hooks on mainnet. Do not reuse demo keys with real funds.

See [docs/DISCLAIMER.md](docs/DISCLAIMER.md).

## What it shows

A visitor pays a native XAH "invoice" to a Husband account. Hooks split the money:

| Hop | Rule |
|-----|------|
| Tax | `floor(P * 20%)` from Husband |
| Wife | `floor(P * 60%)` from Husband |
| Husband keep | remainder (about 20%) |
| Child 1 / Child 2 | each `floor(W * 20%)` from Wife, only when payment Account is Husband |
| Wife keep | remainder of her cut (about 60% of W) |

Child accounts run **AutoClaim** so Balance Adjustment can accrue over time (not waited on in the live UI).

Dust: if a required emit floors to 0 drops, that account skips emits.

## GitHub Pages

Static site at repo root (`index.html`, `.nojekyll`).

The **hookchain accounts are already on testnet** (addresses in `config/demo-accounts.json`). The page never installs or funds those accounts.

Visitors only:

1. Mint a testnet wallet via faucet
2. Pay the demo Husband invoice
3. Watch the Payment Flow light up from the live wss stream

Theme tokens follow the xahaudao.com palette (navy / gold / electric) with a custom **Payment Flow** layout.

## Repo layout

```
hooks/HusbandSplit   Payment splitter (TAX + WIFE)
hooks/WifeSplit      Husband-gated splitter (C1 + C2)
hooks/AutoClaim      Vendored HandyHooks AutoClaim for kids
assets/              Pages UI
config/              Public demo addresses (no seeds)
scripts/             install-demo.mjs, smoke-pay.mjs
docs/                Flow + disclaimer
```

## Hook hashes (this tree)

| Hook | SHA512Half | Wasm |
|------|------------|------|
| HusbandSplit | `3FEB8A5523744CAC26D38184BBD22F3341123A175C05FA4A8F603DFA92D4364F` | 2224 B |
| WifeSplit | `63DACB2A8B85584421A1885D5203797E91C828F480E0E1E6D70EF97F32A1793A` | 2333 B |
| AutoClaim | `D36C9CED3FA5B81FDBD7D50F5434D1252B92E38ED28A47F16663E143B250BD02` | (vendored) |

Rebuild after source changes. Hashes will change.

## Maintainer: install on testnet (once)

Faucet rate-limits creates. The installer **faucets one bank wallet**, then **Payment-distributes** to Husband / Wife / Tax / Child1 / Child2, installs Hooks, and writes public addresses only.

```powershell
cd scripts
npm install
node install-demo.mjs
```

Writes:

- `config/demo-accounts.json` (public addresses + hook hashes, safe to commit)
- Seeds to `%USERPROFILE%\.family-pay-hookchain\demo-accounts.local.json` (or `SEEDS_OUT`). **Never commit seeds. Never put them in this repo.**

Smoke (visitor-style pay against the public config):

```powershell
node smoke-pay.mjs
```

## Build Hooks

Needs clang (scoop llvm), binaryen `wasm-opt`, and local xahc (see HandyHooks LaunchSuite tools).

```powershell
xahc build HusbandSplit.c -o HusbandSplit.raw.wasm --no-lint
wasm-opt -Oz HusbandSplit.raw.wasm -o HusbandSplit.wasm
```

Same for WifeSplit.

## Prior art

- XahauHooks101 Emit_Native multi native emit patterns
- HandyHooks AutoClaim (Balance Adjustment Cron)

## License

MIT for this demo packaging. Respect upstream AutoClaim attribution (Ekiserrepe / HandyHooks README).
