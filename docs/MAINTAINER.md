# Maintainer notes

Experimental **Xahau testnet** only (NetworkID 21338).

## Install hookchain once

Faucet rate-limits creates. The installer faucets **one bank wallet**, then Payment-distributes to Husband / Wife / Tax / Child1 / Child2, installs Hooks, and writes public addresses only.

```powershell
cd scripts
npm install
node install-demo.mjs
```

Writes:

- `config/demo-accounts.json` (public addresses + hook hashes, safe to commit)
- Seeds to `%USERPROFILE%\.family-pay-hookchain\demo-accounts.local.json` (or `SEEDS_OUT`)

**Never commit seeds. Never put them in this repo.**

Smoke:

```powershell
node smoke-pay.mjs
```

## Build Hooks

Needs clang (scoop llvm), binaryen `wasm-opt`, and local xahc.

```powershell
xahc build HusbandSplit.c -o HusbandSplit.raw.wasm --no-lint
wasm-opt -Oz HusbandSplit.raw.wasm -o HusbandSplit.wasm
```

Same for WifeSplit.

## GitHub Pages

Static site at repo root (`index.html`, `.nojekyll`). Deploy from `main` / root. The page never installs or funds the hookchain accounts. Visitors only faucet their own wallet and pay Husband.
