# Money path

See the main [README](../README.md) and [explain.html](../explain.html) for the full hookchain story.

Visitor pays native XAH amount `P` to the **Husband** demo account.

```
Visitor --P--> Husband
                 |-- floor(P*20%) --> Tax
                 |-- floor(P*60%) --> Wife
                 +-- remainder    stays (about 20%)

Wife (only if payment Account == Husband)
  |-- floor(W*20%) --> Child1 (AutoClaim)
  |-- floor(W*20%) --> Child2 (AutoClaim)
  +-- remainder    stays (about 60% of W)
```

## Dust

If any required emit amount floors to 0 drops, that account skips its emits and keeps the inbound payment.

## Live UI

The Pages demo watches `wss://xahau-test.net` for Payments matching those accounts and amounts, then lights each node in the Payment Flow.
