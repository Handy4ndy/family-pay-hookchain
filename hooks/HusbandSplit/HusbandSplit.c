/**************************************************************
 * HusbandSplit (HS) - Family Pay Hookchain
 * Author: @Handy_4ndy
 *
 * Experimental testnet demo only.
 *
 * On inbound native XAH Payment:
 *   Tax  = floor(P * 20 / 100)
 *   Wife = floor(P * 60 / 100)
 * Remainder stays on this account (~20%).
 *
 * Dust: if Tax or Wife floors to 0, skip both emits and accept.
 * Non-XAH: accept without split.
 * Outgoing Payments from this account: accept.
 *
 * Params (SetHook):
 *   TAX  (20) - tax / accountant account
 *   WIFE (20) - partner account
 *
 * Prior art: XahauHooks101 Emit_Native install_multi_native_emit
 **************************************************************/

#include "hookapi.h"

int64_t hook(uint32_t reserved)
{
    TRACESTR("HS :: HusbandSplit :: Called.");

    uint8_t hook_acc[20];
    hook_account(SBUF(hook_acc));

    uint8_t otxn_acc[20];
    otxn_field(SBUF(otxn_acc), sfAccount);

    int64_t tt = otxn_type();

    /* Outgoing from hook account (includes our emits): pass through */
    if (BUFFER_EQUAL_20(hook_acc, otxn_acc) && tt == ttPAYMENT)
        accept(SBUF("HS :: outgoing ok"), __LINE__);

    if (tt != ttPAYMENT)
        accept(SBUF("HS :: non-payment"), __LINE__);

    uint8_t amount_buffer[8];
    int64_t amount_len = otxn_field(SBUF(amount_buffer), sfAmount);

    /* Non-XAH: accept without split */
    if (amount_len != 8)
        accept(SBUF("HS :: non-XAH skip"), __LINE__);

    int64_t otxn_drops = AMOUNT_TO_DROPS(amount_buffer);
    if (otxn_drops <= 0)
        accept(SBUF("HS :: dust skip"), __LINE__);

    uint64_t P = (uint64_t)otxn_drops;
    uint64_t tax_amt = (P * 20ULL) / 100ULL;
    uint64_t wife_amt = (P * 60ULL) / 100ULL;

    /* Dust: either leg floors to 0 -> no split */
    if (tax_amt == 0 || wife_amt == 0)
        accept(SBUF("HS :: dust no-split"), __LINE__);

    uint8_t tax_acc[20];
    if (hook_param(SBUF(tax_acc), "TAX", 3) != 20)
        rollback(SBUF("HS :: TAX param missing"), __LINE__);

    uint8_t wife_acc[20];
    if (hook_param(SBUF(wife_acc), "WIFE", 4) != 20)
        rollback(SBUF("HS :: WIFE param missing"), __LINE__);

    if (BUFFER_EQUAL_20(tax_acc, wife_acc))
        rollback(SBUF("HS :: TAX==WIFE"), __LINE__);

    etxn_reserve(2);

    uint8_t txn_tax[PREPARE_PAYMENT_SIMPLE_SIZE];
    uint32_t tax_len = sizeof(txn_tax);
    PREPARE_PAYMENT_SIMPLE(txn_tax, tax_amt, tax_acc, 0, 0, tax_len);

    uint8_t txn_wife[PREPARE_PAYMENT_SIMPLE_SIZE];
    uint32_t wife_len = sizeof(txn_wife);
    PREPARE_PAYMENT_SIMPLE(txn_wife, wife_amt, wife_acc, 0, 0, wife_len);

    uint8_t emithash1[32];
    uint8_t emithash2[32];

    if (emit(SBUF(emithash1), SBUF(txn_tax)) != 32)
        rollback(SBUF("HS :: emit TAX fail"), __LINE__);

    if (emit(SBUF(emithash2), SBUF(txn_wife)) != 32)
        rollback(SBUF("HS :: emit WIFE fail"), __LINE__);

    accept(SBUF("HS :: split ok"), __LINE__);

    _g(1, 1);
    return 0;
}
