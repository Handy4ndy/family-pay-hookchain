/**************************************************************
 * WifeSplit (WS) - Family Pay Hookchain
 * Author: @Handy_4ndy
 *
 * Experimental testnet demo only.
 *
 * On inbound native XAH Payment FROM husband only:
 *   Child1 = floor(W * 20 / 100)
 *   Child2 = floor(W * 20 / 100)
 * Remainder stays on this account (~60% of W).
 *
 * Payments from anyone else: accept, no emit.
 * Dust: if either child share floors to 0, skip both emits.
 * Non-XAH: accept without split.
 * Outgoing Payments from this account: accept.
 *
 * Params (SetHook):
 *   HUSB (20) - husband account (gate)
 *   C1   (20) - child savings 1
 *   C2   (20) - child savings 2
 *
 * Prior art: XahauHooks101 Emit_Native install_multi_native_emit
 **************************************************************/

#include "hookapi.h"

int64_t hook(uint32_t reserved)
{
    TRACESTR("WS :: WifeSplit :: Called.");

    uint8_t hook_acc[20];
    hook_account(SBUF(hook_acc));

    uint8_t otxn_acc[20];
    otxn_field(SBUF(otxn_acc), sfAccount);

    int64_t tt = otxn_type();

    if (BUFFER_EQUAL_20(hook_acc, otxn_acc) && tt == ttPAYMENT)
        accept(SBUF("WS :: outgoing ok"), __LINE__);

    if (tt != ttPAYMENT)
        accept(SBUF("WS :: non-payment"), __LINE__);

    uint8_t husb_acc[20];
    if (hook_param(SBUF(husb_acc), "HUSB", 4) != 20)
        rollback(SBUF("WS :: HUSB param missing"), __LINE__);

    /* Only cascade when the payment came from husband */
    if (!BUFFER_EQUAL_20(otxn_acc, husb_acc))
        accept(SBUF("WS :: not husband skip"), __LINE__);

    uint8_t amount_buffer[8];
    int64_t amount_len = otxn_field(SBUF(amount_buffer), sfAmount);

    if (amount_len != 8)
        accept(SBUF("WS :: non-XAH skip"), __LINE__);

    int64_t otxn_drops = AMOUNT_TO_DROPS(amount_buffer);
    if (otxn_drops <= 0)
        accept(SBUF("WS :: dust skip"), __LINE__);

    uint64_t W = (uint64_t)otxn_drops;
    uint64_t c1_amt = (W * 20ULL) / 100ULL;
    uint64_t c2_amt = (W * 20ULL) / 100ULL;

    if (c1_amt == 0 || c2_amt == 0)
        accept(SBUF("WS :: dust no-split"), __LINE__);

    uint8_t c1_acc[20];
    if (hook_param(SBUF(c1_acc), "C1", 2) != 20)
        rollback(SBUF("WS :: C1 param missing"), __LINE__);

    uint8_t c2_acc[20];
    if (hook_param(SBUF(c2_acc), "C2", 2) != 20)
        rollback(SBUF("WS :: C2 param missing"), __LINE__);

    if (BUFFER_EQUAL_20(c1_acc, c2_acc))
        rollback(SBUF("WS :: C1==C2"), __LINE__);

    etxn_reserve(2);

    uint8_t txn1[PREPARE_PAYMENT_SIMPLE_SIZE];
    uint32_t len1 = sizeof(txn1);
    PREPARE_PAYMENT_SIMPLE(txn1, c1_amt, c1_acc, 0, 0, len1);

    uint8_t txn2[PREPARE_PAYMENT_SIMPLE_SIZE];
    uint32_t len2 = sizeof(txn2);
    PREPARE_PAYMENT_SIMPLE(txn2, c2_amt, c2_acc, 0, 0, len2);

    uint8_t emithash1[32];
    uint8_t emithash2[32];

    if (emit(SBUF(emithash1), SBUF(txn1)) != 32)
        rollback(SBUF("WS :: emit C1 fail"), __LINE__);

    if (emit(SBUF(emithash2), SBUF(txn2)) != 32)
        rollback(SBUF("WS :: emit C2 fail"), __LINE__);

    accept(SBUF("WS :: split ok"), __LINE__);

    _g(1, 1);
    return 0;
}
