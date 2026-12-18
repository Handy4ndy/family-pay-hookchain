# HusbandSplit (HS)

Experimental **Xahau testnet** Hook for the Family Pay Hookchain demo.

## Behaviour

Inbound native XAH Payment `P`:

- Emit `floor(P * 20 / 100)` to `TAX`
- Emit `floor(P * 60 / 100)` to `WIFE`
- Remainder stays on the hook account

If either emit amount floors to 0, skip both emits. Non-XAH inbound is accepted without splitting. Outgoing Payments are accepted.

## Params

| Name | Size | Meaning |
|------|------|---------|
| TAX | 20 | Tax / accountant AccountID |
| WIFE | 20 | Partner AccountID |

## HookOn / HookCanEmit

Payment only (active-low bit 0 cleared):

`FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBFFFFE`

## Flags

`hsfOVERRIDE` (1) is enough for this slot.

## Build

```text
xahc build HusbandSplit.c -o HusbandSplit.raw.wasm --no-lint
wasm-opt -Oz HusbandSplit.raw.wasm -o HusbandSplit.wasm
```

Testnet only. Not for mainnet or real payroll.
