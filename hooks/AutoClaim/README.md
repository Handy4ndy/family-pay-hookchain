# AutoClaim Hook (ACH) - Xahau HandyHook Collection

Vendored into **Family Pay Hookchain** for the two child savings accounts on the experimental testnet demo. Prefer the upstream HandyHooks package for production work.

## Overview

**AutoClaim** automatically claims the Xahau network **Balance Adjustment** (about 4% APR / about 0.34% per month) into the hook account, then re-arms a `CronSet` so claims keep running without manual action.

It is safe to install **alongside other Cron Hooks** on the same account (for example a game dealer that fires Cron every few seconds). Xahau allows **one Cron object per account**. Deal CronSets replace this park. Blackjack Table idle re-parks AutoClaim and sets shared-state `CRONKIND`. Install HookParameter **`BJNS`** (32-byte shared Blackjack namespace) so AutoClaim can read/write `CRONKIND` and cheap-skip deal Crons.

Adapted from [Ekiserrepe/cron-claimreward-xahau](https://github.com/Ekiserrepe/cron-claimreward-xahau). The public hash `805351CE...` emits `ClaimReward` on **every** Cron. Do **not** install that raw wasm on an account that already has frequent Cron.

Also shipped as **Blackjack dealer slot 2** under `HandyHooks/Blackjack/` (`AutoClaim.c`).

## Hook hash (testnet build)

| Network | HookHash | Wasm |
| --- | --- | --- |
| xahau-test.net | `139FDA0B273C16A090B1DC8C94A5843DCDE1FC15BA94CA9277388272CB141475` | `AutoClaim.wasm` (about 1151 B) |

Rebuild after any source change. Hash will change. Prefer installing by `CreateCode` from this folder's wasm, or by the hash above once it is on the ledger.

## Behaviour

```
Cron tick
  -> cooldown active?          -> accept "AC :: wait"
  -> RewardTime present and
    now < RewardTime + delay? -> accept "AC :: wait"
  -> else (cold start or due)
      emit ClaimReward (Issuer = genesis)
      emit CronSet (StartTime = now + rearm, Delay = rearm, Repeat = 12)
      save debounce timestamp
      accept "AC :: opt-in" or "AC :: claim"
```

| Constant | Value | Meaning |
| --- | --- | --- |
| `REWARD_DELAY` | 2599980 s | Protocol window (30d 2h 13m) |
| `REARM_DELAY` | 2603580 s | Rearm Cron (+1h safety) |
| `EMIT_COOLDOWN` | 600 s | Debounce after an emit attempt |
| `REPEAT_COUNT` | 12 | CronSet repeats (about 1 year) |

Genesis Issuer: `rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh`

## Install

### Account flags

- `asfTshCollect` (**SetFlag 11**, not 9) on the account (required for Cron weak execution / TSH). Flag 9 is DepositAuth and blocks inbound Payments.
- SetHook Flags **5** = `hsfOVERRIDE | hsfCOLLECT`

### HookOn / HookCanEmit

| Field | Hex (active-low) | Fires / may emit |
| --- | --- | --- |
| HookOn | `FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFFFFFFFFFFFFFBFFFFF` | Cron only |
| HookCanEmit | `FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBDFFFFFFFFFFFFFFFFFFBFFFFF` | ClaimReward + CronSet |

### Example SetHook (single Hook account)

```json
{
  "TransactionType": "SetHook",
  "Account": "<your-r-address>",
  "NetworkID": 21338,
  "Hooks": [
    {
      "Hook": {
        "CreateCode": "<AutoClaim.wasm hex>",
        "HookOn": "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFFFFFFFFFFFFFBFFFFF",
        "HookCanEmit": "FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFBDFFFFFFFFFFFFFFFFFFBFFFFF",
        "HookNamespace": "<32-byte hex unique to this install>",
        "Flags": 5,
        "HookApiVersion": 0
      }
    }
  ]
}
```

Use a **dedicated HookNamespace** for AutoClaim debounce state. Do not share a namespace with other Hooks' business state.

### Blackjack chain install

Pass HookParameter **`BJNS`** = Cashier/Table shared namespace (32-byte hex). Shared state key `CRONKIND`: `1`=deal Cron, `2`=AutoClaim park. Deal Crons map to cheap `AC :: wait`. Table idle only unsets or re-parks when kind is not AC.

### Chain install (e.g. with Blackjack)

Install as **last** slot after gameplay Hooks. On Cron, earlier Hooks run first. AutoClaim must always accept when not claiming. See `Blackjack/DEPLOY.md`.

## Build

```powershell
$xahc = "..\LaunchSuite\tools\xahc\xahc-1.13.0-x86_64-pc-windows-msvc\xahc.exe"
& $xahc build AutoClaim.c -o AutoClaim.wasm --no-lint --cflag "-Wno-error=incompatible-pointer-types" --cflag "-Wno-error=int-conversion"
wasm-opt -Oz AutoClaim.wasm -o AutoClaim.wasm
```

## Return strings

| String | Meaning |
| --- | --- |
| `AC :: pass` | Non-Cron (should not fire if HookOn is Cron-only) |
| `AC :: wait` | Not due / cooldown |
| `AC :: opt-in` | First ClaimReward + CronSet re-arm emitted |
| `AC :: claim` | Due ClaimReward + CronSet re-arm emitted |
| `AC :: claim emit` / `AC :: cron emit` / `AC :: reserve` | Emit failure (rollback) |

## State

Local Hook state key `ACLAST` (32-byte key, 4-byte big-endian last emit time). Used only for debounce.

## Security notes

- No Payment / Escrow emits. Only ClaimReward + CronSet.
- No Hook parameters. Issuer is hardcoded to genesis.
- Keep enough XAH for emitted tx fees (TSH collect pays Cron execution).
- Full 30-day cycle is protocol-bound. Verify cold start + `AC :: wait` under load on testnet first.

## Credits

- Original Cron ClaimReward pattern: Denis Angell / Satish (XRPL Labs) via Ekiserrepe's open-source wizard
- Hardened gate + CronSet self-rearm for multi-Cron accounts: @Handy_4ndy / HandyHooks

## Disclaimer

Provided as-is for Xahau testnet and mainnet operators. You are responsible for account flags, float, and verifying SetHook results before locking keys.
