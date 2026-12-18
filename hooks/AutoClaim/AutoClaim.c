/**************************************************************
 * Blackjack AutoClaim Hook (slot 2)
 * Author: @Handy_4ndy
 *
 * Library package: HandyHooks/AutoClaim/ (same source + README).
 *
 * Cron-only: claim Xahau Balance Adjustment (~4% APR) into the
 * dealer pot, then re-arm CronSet. Hardened for coexistence with
 * Table's frequent deal Cron (CRONKIND gate + debounce).
 *
 * Install HookParameter BJNS = shared BlackjackPages namespace (32 bytes)
 * so CRONKIND can be read/written via state_foreign.
 *
 * Adapted from Ekiserrepe/cron-claimreward-xahau claimReward.c
 * (public hash 805351CE... is Cron-fire-always; do not install raw).
 **************************************************************/

#include "hookapi.h"

#define AC_OK(x) return accept(SBUF("AC :: " x), __LINE__)
#define AC_NO(x) return rollback(SBUF("AC :: " x), __LINE__)

/* Must match Table.c AC_REWARD_DELAY / AC_REARM_DELAY.
 * Balance Adjustment window is exactly 2,600,000s
 * (30d + 2h + 13m + 20s), not a clean 30 days. Re-arm +1h after open. */
#define REWARD_DELAY 2600000U
#define REARM_DELAY 2603600U
#define REPEAT_COUNT 12U
#define EMIT_COOLDOWN 600U

#define CRONKIND_DEAL 1U
#define CRONKIND_AC 2U

#define HOOK_INLINE static inline __attribute__((always_inline))

#define COPY20(d, s)                                                          \
    do                                                                        \
    {                                                                         \
        (d)[0] = (s)[0];                                                      \
        (d)[1] = (s)[1];                                                      \
        (d)[2] = (s)[2];                                                      \
        (d)[3] = (s)[3];                                                      \
        (d)[4] = (s)[4];                                                      \
        (d)[5] = (s)[5];                                                      \
        (d)[6] = (s)[6];                                                      \
        (d)[7] = (s)[7];                                                      \
        (d)[8] = (s)[8];                                                      \
        (d)[9] = (s)[9];                                                      \
        (d)[10] = (s)[10];                                                    \
        (d)[11] = (s)[11];                                                    \
        (d)[12] = (s)[12];                                                    \
        (d)[13] = (s)[13];                                                    \
        (d)[14] = (s)[14];                                                    \
        (d)[15] = (s)[15];                                                    \
        (d)[16] = (s)[16];                                                    \
        (d)[17] = (s)[17];                                                    \
        (d)[18] = (s)[18];                                                    \
        (d)[19] = (s)[19];                                                    \
    } while (0)

/* Genesis issuer rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh */
static const uint8_t GENESIS[20] = {
    0xB5U, 0xF7U, 0x62U, 0x79U, 0x8AU, 0x53U, 0xD5U, 0x43U, 0xA0U, 0x14U,
    0xCAU, 0xF8U, 0xB2U, 0x97U, 0xCFU, 0xF8U, 0xF2U, 0xF9U, 0x37U, 0xE8U};

static uint8_t LAST_KEY[32] = {
    'A', 'C', 'L', 'A', 'S', 'T', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0,   0,   0,   0,   0,   0,   0, 0, 0, 0, 0, 0, 0, 0, 0, 0};

static uint8_t CRONKIND_KEY[32] = {
    'C', 'R', 'O', 'N', 'K', 'I', 'N', 'D', 0, 0, 0, 0, 0, 0, 0, 0,
    0,   0,   0,   0,   0,   0,   0,   0, 0, 0, 0, 0, 0, 0, 0, 0};

static uint8_t BJNS[32];
static uint8_t ME[20];
static int32_t HAVE_BJNS = 0;

HOOK_INLINE uint32_t
get_u32(const uint8_t* p)
{
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) |
           ((uint32_t)p[2] << 8) | (uint32_t)p[3];
}

HOOK_INLINE void
put_u32(uint8_t* p, uint32_t v)
{
    p[0] = (uint8_t)(v >> 24);
    p[1] = (uint8_t)(v >> 16);
    p[2] = (uint8_t)(v >> 8);
    p[3] = (uint8_t)v;
}

HOOK_INLINE uint8_t*
put_fid(uint8_t* p, uint32_t field)
{
    uint32_t type = field >> 16;
    uint32_t nth = field & 0xFFFFU;
    if (type < 16 && nth < 16)
        *p++ = (uint8_t)((type << 4) | nth);
    else if (type < 16)
    {
        *p++ = (uint8_t)(type << 4);
        *p++ = (uint8_t)nth;
    }
    else if (nth < 16)
    {
        *p++ = (uint8_t)nth;
        *p++ = (uint8_t)type;
    }
    else
    {
        *p++ = 0;
        *p++ = (uint8_t)type;
        *p++ = (uint8_t)nth;
    }
    return p;
}

HOOK_INLINE uint8_t*
put_u16f(uint8_t* p, uint32_t field, uint16_t v)
{
    p = put_fid(p, field);
    *p++ = (uint8_t)(v >> 8);
    *p++ = (uint8_t)v;
    return p;
}

HOOK_INLINE uint8_t*
put_u32f(uint8_t* p, uint32_t field, uint32_t v)
{
    p = put_fid(p, field);
    put_u32(p, v);
    return p + 4;
}

HOOK_INLINE uint8_t*
put_acc(uint8_t* p, uint32_t field, const uint8_t acc[20])
{
    p = put_fid(p, field);
    *p++ = 20;
    COPY20(p, acc);
    return p + 20;
}

HOOK_INLINE int64_t
emit_prepared(uint8_t* raw, uint32_t raw_len)
{
    uint8_t prepared[512];
    int64_t plen = prepare((uint32_t)prepared, 512, (uint32_t)raw, raw_len);
    if (plen < 0)
        return plen;
    uint8_t hash[32];
    return emit((uint32_t)hash, 32, (uint32_t)prepared, (uint32_t)plen);
}

HOOK_INLINE void
load_bjns(void)
{
    /* HookParameter name "BJNS" */
    uint8_t name[4] = {'B', 'J', 'N', 'S'};
    if (hook_account((uint32_t)ME, 20) != 20)
        return;
    if (hook_param((uint32_t)BJNS, 32, (uint32_t)name, 4) == 32)
        HAVE_BJNS = 1;
}

HOOK_INLINE uint8_t
foreign_cronkind(void)
{
    if (!HAVE_BJNS)
        return 0;
    uint8_t v[1];
    if (state_foreign((uint32_t)v, 1, (uint32_t)CRONKIND_KEY, 32, (uint32_t)BJNS,
                      32, (uint32_t)ME, 20) != 1)
        return 0;
    return v[0];
}

HOOK_INLINE void
foreign_set_cronkind_ac(void)
{
    if (!HAVE_BJNS)
        return;
    uint8_t v[1];
    v[0] = CRONKIND_AC;
    state_foreign_set((uint32_t)v, 1, (uint32_t)CRONKIND_KEY, 32, (uint32_t)BJNS,
                      32, (uint32_t)ME, 20);
}

HOOK_INLINE int64_t
emit_claim_reward(void)
{
    uint8_t raw[64];
    uint8_t* b = raw;
    b = put_u16f(b, sfTransactionType, ttCLAIM_REWARD);
    b = put_acc(b, sfIssuer, GENESIS);
    return emit_prepared(raw, (uint32_t)(b - raw));
}

HOOK_INLINE uint32_t
park_start(uint32_t now, int32_t opted, uint32_t reward_time)
{
    uint32_t start = now + REARM_DELAY;
    if (opted)
    {
        uint64_t due = (uint64_t)reward_time + (uint64_t)REWARD_DELAY;
        if (due > (uint64_t)start)
            start = (uint32_t)due;
        else if (due <= (uint64_t)now)
            start = now + 60U;
    }
    return start;
}

HOOK_INLINE int64_t
emit_rearm_cron(uint32_t now, int32_t opted, uint32_t reward_time)
{
    uint32_t start = park_start(now, opted, reward_time);
    uint8_t raw[64];
    uint8_t* b = raw;
    b = put_u16f(b, sfTransactionType, ttCRON_SET);
    b = put_u32f(b, sfStartTime, start);
    b = put_u32f(b, sfRepeatCount, REPEAT_COUNT);
    b = put_u32f(b, sfDelaySeconds, REARM_DELAY);
    return emit_prepared(raw, (uint32_t)(b - raw));
}

HOOK_INLINE int32_t
read_reward_time(uint32_t* out)
{
    uint8_t kl[34];
    if (util_keylet((uint32_t)kl, 34, KEYLET_ACCOUNT, (uint32_t)ME, 20, 0, 0, 0, 0) !=
        34)
        return 0;
    if (slot_set((uint32_t)kl, 34, 1) < 0)
        return 0;
    if (slot_subfield(1, sfRewardTime, 2) < 0)
        return 0;
    uint8_t raw[8];
    if (slot((uint32_t)raw, 8, 2) != 4)
        return 0;
    *out = get_u32(raw);
    return 1;
}

HOOK_INLINE int32_t
load_last_emit(uint32_t* out)
{
    uint8_t raw[4];
    int64_t n = state((uint32_t)raw, 4, (uint32_t)LAST_KEY, 32);
    if (n != 4)
        return 0;
    *out = get_u32(raw);
    return 1;
}

HOOK_INLINE void
save_last_emit(uint32_t now)
{
    uint8_t raw[4];
    put_u32(raw, now);
    state_set((uint32_t)raw, 4, (uint32_t)LAST_KEY, 32);
}

int64_t
cbak(uint32_t reserved)
{
    (void)reserved;
    _g(1, 1);
    AC_OK("cbak");
}

int64_t
hook(uint32_t reserved)
{
    (void)reserved;
    _g(1, 1);

    if (otxn_type() != ttCRON)
        AC_OK("pass");

    load_bjns();

    /* Non-AC Cron (DEAL or missing/0): cheap wait. Missing kind is treated as
     * DEAL so leftover deal ticks do not fall into RewardTime work. */
    if (foreign_cronkind() != CRONKIND_AC)
        AC_OK("wait");

    uint32_t now = (uint32_t)ledger_last_time();
    uint32_t last = 0;
    int32_t have_last = load_last_emit(&last);
    if (have_last && now < last + EMIT_COOLDOWN)
        AC_OK("wait");

    uint32_t reward_time = 0;
    int32_t opted = read_reward_time(&reward_time);
    if (opted)
    {
        uint64_t due = (uint64_t)reward_time + (uint64_t)REWARD_DELAY;
        if ((uint64_t)now < due)
            AC_OK("wait");
    }

    if (etxn_reserve(2) < 0)
        AC_NO("reserve");

    if (emit_claim_reward() != 32)
        AC_NO("claim emit");
    if (emit_rearm_cron(now, opted, reward_time) != 32)
        AC_NO("cron emit");

    save_last_emit(now);
    foreign_set_cronkind_ac();
    if (opted)
        AC_OK("claim");
    AC_OK("opt-in");
}
