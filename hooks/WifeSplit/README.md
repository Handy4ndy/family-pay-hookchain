# WifeSplit (WS)

Experimental **Xahau testnet** Hook for the Family Pay Hookchain demo.

## Behaviour

Inbound native XAH Payment `W` **only when** `sfAccount` equals param `HUSB`:

- Emit `floor(W * 20 / 100)` to `C1`
- Emit `floor(W * 20 / 100)` to `C2`
- Remainder stays on the hook account

Payments from anyone else are accepted with no emits. Dust (either child share floors to 0) skips both emits. Non-XAH inbound is accepted without splitting.

## Params

| Name | Size | Meaning |
|------|------|---------|
| HUSB | 20 | Husband AccountID (trigger gate) |
| C1 | 20 | Child savings 1 |
| C2 | 20 | Child savings 2 |

## HookOn / HookCanEmit

Payment only:

`FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBFFFFE`

## Flags

`hsfOVERRIDE` (1).

## Build

```text
xahc build WifeSplit.c -o WifeSplit.raw.wasm --no-lint
wasm-opt -Oz WifeSplit.raw.wasm -o WifeSplit.wasm
```

Testnet only. Not for mainnet or real payroll.
