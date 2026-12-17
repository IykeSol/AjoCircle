#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env, String,
};

macro_rules! assert_err {
    ($e:expr, $err:expr) => {{
        let r = $e;
        let got = std::format!("{:?}", r);
        let want = std::format!("Error(Contract, #{})", $err as u32);
        assert!(got.contains(&want) && !got.starts_with("Ok(Ok("), "expected {} got {}", want, got);
    }};
}

const UNIT: i128 = 10_000_000;
const AMOUNT: i128 = 20 * UNIT;
const DEPOSIT: i128 = 20 * UNIT;
const WEEK: u64 = 7 * 24 * 60 * 60;

struct Setup {
    env: Env,
    ajo: AjoContractClient<'static>,
    token: TokenClient<'static>,
    minter: StellarAssetClient<'static>,
    token_id: Address,
    contract: Address,
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&env);
    let token_id = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let contract = env.register(AjoContract, (admin.clone(),));
    let ajo = AjoContractClient::new(&env, &contract);
    let token = TokenClient::new(&env, &token_id);
    let minter = StellarAssetClient::new(&env, &token_id);
    Setup { env, ajo, token, minter, token_id, contract }
}

fn funded(s: &Setup) -> Address {
    let a = Address::generate(&s.env);
    s.minter.mint(&a, &(1_000 * UNIT));
    a
}

/// Creates a circle with `n` members already joined. Returns (id, members).
fn circle_with(s: &Setup, n: u32, max: u32, deposit: i128) -> (u32, std::vec::Vec<Address>) {
    let creator = funded(s);
    let id = s.ajo.create_circle(
        &creator,
        &String::from_str(&s.env, "Mama Nkechi's circle"),
        &s.token_id,
        &AMOUNT,
        &WEEK,
        &max,
        &deposit,
        &None,
        &None,
    );
    let mut members = std::vec![creator];
    for _ in 1..n {
        let m = funded(s);
        s.ajo.join(&id, &m, &None);
        members.push(m);
    }
    (id, members)
}

#[test]
fn happy_path_all_rounds() {
    let s = setup();
    let (id, members) = circle_with(&s, 4, 4, DEPOSIT);
    let start_bal = 1_000 * UNIT - DEPOSIT;
    for m in &members {
        assert_eq!(s.token.balance(m), start_bal);
    }
    s.ajo.start(&id);
    assert_eq!(s.ajo.get_circle(&id).status, Status::Active);

    for round in 0..4u32 {
        for m in &members {
            s.ajo.contribute(&id, m);
        }
        let r = s.ajo.get_round(&id, &round);
        assert_eq!(r.pot, AMOUNT * 4);
        assert_eq!(r.recipient, members[round as usize]);
        let paid = s.ajo.payout(&id);
        assert_eq!(paid, AMOUNT * 4);
        assert!(s.ajo.get_member(&id, &members[round as usize]).received);
    }
    let c = s.ajo.get_circle(&id);
    assert_eq!(c.status, Status::Completed);
    assert_eq!(c.total_paid_out, AMOUNT * 16);
    assert_eq!(c.total_shortfall, 0);
    assert!(s.ajo.get_round_status(&id).is_none());

    // everyone paid 4x and received 4x once: net zero, deposit still held
    for m in &members {
        assert_eq!(s.token.balance(m), start_bal);
        assert_eq!(s.ajo.withdraw_deposit(&id, m), DEPOSIT);
        assert_eq!(s.token.balance(m), 1_000 * UNIT);
    }
    assert_eq!(s.token.balance(&s.contract), 0);
    assert_eq!(s.ajo.circles_of(&members[1]).len(), 1);
}

#[test]
#[should_panic(expected = "Error(Contract, #12)")]
fn double_contribution_rejected() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, 0);
    s.ajo.start(&id);
    s.ajo.contribute(&id, &members[0]);
    s.ajo.contribute(&id, &members[0]);
}

#[test]
fn double_payout_rejected() {
    let s = setup();
    let (id, members) = circle_with(&s, 3, 3, DEPOSIT);
    s.ajo.start(&id);
    for m in &members {
        s.ajo.contribute(&id, m);
    }
    s.ajo.payout(&id);
    // next round has nobody paid and is not past its deadline
    let res = s.ajo.try_payout(&id);
    assert_err!(res, Error::PayoutNotDue);
    // round 0 recipient received exactly once
    assert_eq!(s.token.balance(&members[0]), 1_000 * UNIT - DEPOSIT - AMOUNT + AMOUNT * 3);
}

#[test]
fn double_payout_on_final_round_rejected() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, 0);
    s.ajo.start(&id);
    for _ in 0..2 {
        for m in &members {
            s.ajo.contribute(&id, m);
        }
        s.ajo.payout(&id);
    }
    assert_err!(s.ajo.try_payout(&id), Error::NotActive);
}

#[test]
fn non_member_rejected() {
    let s = setup();
    let (id, _members) = circle_with(&s, 2, 3, 0);
    s.ajo.start(&id);
    let stranger = funded(&s);
    assert_err!(s.ajo.try_contribute(&id, &stranger), Error::NotMember);
    assert_err!(s.ajo.try_get_member(&id, &stranger), Error::NotMember);
}

#[test]
fn join_after_start_rejected() {
    let s = setup();
    let (id, _members) = circle_with(&s, 2, 4, 0);
    s.ajo.start(&id);
    let late = funded(&s);
    assert_err!(s.ajo.try_join(&id, &late, &None), Error::NotOpen);
}

#[test]
fn join_full_and_duplicate_rejected() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, 0);
    let extra = funded(&s);
    assert_err!(s.ajo.try_join(&id, &extra, &None), Error::CircleFull);
    let (id2, members2) = circle_with(&s, 2, 3, 0);
    assert_err!(s.ajo.try_join(&id2, &members2[1], &None), Error::AlreadyMember);
    let _ = members;
}

#[test]
fn start_needs_two_members() {
    let s = setup();
    let (id, _m) = circle_with(&s, 1, 3, 0);
    assert_err!(s.ajo.try_start(&id), Error::NotEnoughMembers);
}

#[test]
fn start_is_creator_only() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, 0);
    // with real auth, only the creator's signature is accepted
    s.env.set_auths(&[]);
    let res = s.ajo.try_start(&id);
    assert!(res.is_err());
    s.env.mock_all_auths();
    s.ajo.start(&id);
    let auths = s.env.auths();
    assert_eq!(auths[0].0, members[0]);
}

#[test]
fn missed_payment_covered_by_deposit() {
    let s = setup();
    let (id, members) = circle_with(&s, 3, 3, DEPOSIT);
    s.ajo.start(&id);
    s.ajo.contribute(&id, &members[0]);
    s.ajo.contribute(&id, &members[1]);
    // members[2] misses. Period ends.
    s.env.ledger().set_timestamp(1_000_000 + WEEK + 1);
    let pot = s.ajo.payout(&id);
    assert_eq!(pot, AMOUNT * 3);
    let r = s.ajo.get_round(&id, &0);
    assert_eq!(r.states.get(2).unwrap(), PayState::Covered);
    assert_eq!(r.shortfall, 0);
    let m = s.ajo.get_member(&id, &members[2]);
    assert_eq!(m.deposit_left, 0);
    assert_eq!(m.missed, 1);
}

#[test]
fn deposit_too_small_pays_short_and_records_it() {
    let s = setup();
    let small = 5 * UNIT;
    let (id, members) = circle_with(&s, 3, 3, small);
    s.ajo.start(&id);
    s.ajo.contribute(&id, &members[0]);
    s.ajo.contribute(&id, &members[1]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    let pot = s.ajo.payout(&id);
    assert_eq!(pot, AMOUNT * 2 + small);
    let r = s.ajo.get_round(&id, &0);
    assert_eq!(r.states.get(2).unwrap(), PayState::Short);
    assert_eq!(r.shortfall, AMOUNT - small);
    assert_eq!(s.ajo.get_circle(&id).total_shortfall, AMOUNT - small);
    assert_eq!(s.ajo.get_member(&id, &members[2]).deposit_left, 0);
    // the circle keeps going
    assert_eq!(s.ajo.get_circle(&id).round, 1);
}

#[test]
fn payout_before_deadline_without_full_payment_rejected() {
    let s = setup();
    let (id, members) = circle_with(&s, 3, 3, DEPOSIT);
    s.ajo.start(&id);
    s.ajo.contribute(&id, &members[0]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK - 1);
    assert_err!(s.ajo.try_payout(&id), Error::PayoutNotDue);
}

#[test]
fn deposits_withdrawn_correctly_at_end() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, DEPOSIT);
    assert_err!(s.ajo.try_withdraw_deposit(&id, &members[0]), Error::NotCompleted);
    s.ajo.start(&id);
    // round 0: member 1 misses, deposit covers it
    s.ajo.contribute(&id, &members[0]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    s.ajo.payout(&id);
    // round 1: both pay
    s.ajo.contribute(&id, &members[0]);
    s.ajo.contribute(&id, &members[1]);
    s.ajo.payout(&id);
    assert_eq!(s.ajo.get_circle(&id).status, Status::Completed);

    assert_eq!(s.ajo.withdraw_deposit(&id, &members[0]), DEPOSIT);
    assert_err!(s.ajo.try_withdraw_deposit(&id, &members[0]), Error::NothingToWithdraw);
    assert_err!(s.ajo.try_withdraw_deposit(&id, &members[1]), Error::NothingToWithdraw);
    assert_eq!(s.token.balance(&s.contract), 0);
}

#[test]
fn leave_before_start_refunds_and_reorders() {
    let s = setup();
    let (id, members) = circle_with(&s, 3, 4, DEPOSIT);
    s.ajo.leave(&id, &members[1]);
    assert_eq!(s.token.balance(&members[1]), 1_000 * UNIT);
    let c = s.ajo.get_circle(&id);
    assert_eq!(c.members.len(), 2);
    assert_eq!(s.ajo.get_member(&id, &members[2]).position, 1);
    assert_eq!(s.ajo.circles_of(&members[1]).len(), 0);
    assert_err!(s.ajo.try_leave(&id, &members[0]), Error::CreatorCannotLeave);
}

#[test]
fn invalid_params_rejected() {
    let s = setup();
    let c = funded(&s);
    let n = String::from_str(&s.env, "x");
    assert_err!(s.ajo.try_create_circle(&c, &n, &s.token_id, &0, &WEEK, &3, &0, &None, &None), Error::InvalidAmount);
    assert_err!(s.ajo.try_create_circle(&c, &n, &s.token_id, &AMOUNT, &10, &3, &0, &None, &None), Error::InvalidPeriod);
    assert_err!(s.ajo.try_create_circle(&c, &n, &s.token_id, &AMOUNT, &WEEK, &13, &0, &None, &None), Error::InvalidMemberCount);
}

#[test]
fn list_circles_newest_first() {
    let s = setup();
    circle_with(&s, 1, 2, 0);
    circle_with(&s, 1, 2, 0);
    circle_with(&s, 1, 2, 0);
    let all = s.ajo.list_circles(&0, &10);
    assert_eq!(all.len(), 3);
    assert_eq!(all.get(0).unwrap().id, 3);
    assert_eq!(s.ajo.list_circles(&1, &1).get(0).unwrap().id, 2);
    assert_eq!(s.ajo.circle_count(), 3);
}


#[test]
fn passport_tracks_history() {
    let s = setup();
    let (id, members) = circle_with(&s, 3, 3, DEPOSIT);
    s.ajo.start(&id);
    // round 0: members[2] misses
    s.ajo.contribute(&id, &members[0]);
    s.ajo.contribute(&id, &members[1]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    s.ajo.payout(&id);
    for _ in 1..3 {
        for m in &members {
            s.ajo.contribute(&id, m);
        }
        s.ajo.payout(&id);
    }
    let p0 = s.ajo.get_passport(&members[0]);
    assert_eq!(p0.circles_joined, 1);
    assert_eq!(p0.circles_completed, 1);
    assert_eq!(p0.paid_on_time, 3);
    assert_eq!(p0.missed, 0);
    assert_eq!(p0.pots_received, 1);
    assert_eq!(p0.total_saved, AMOUNT * 3);
    let p2 = s.ajo.get_passport(&members[2]);
    assert_eq!(p2.paid_on_time, 2);
    assert_eq!(p2.missed, 1);
    let nobody = s.ajo.get_passport(&Address::generate(&s.env));
    assert_eq!(nobody.circles_joined, 0);
}

#[test]
fn pay_for_someone_else() {
    let s = setup();
    let (id, members) = circle_with(&s, 2, 2, 0);
    s.ajo.start(&id);
    let uncle = funded(&s);
    s.ajo.contribute_for(&id, &uncle, &members[1]);
    assert_eq!(s.token.balance(&uncle), 1_000 * UNIT - AMOUNT);
    assert_eq!(s.token.balance(&members[1]), 1_000 * UNIT);
    assert_eq!(s.ajo.get_round(&id, &0).states.get(1).unwrap(), PayState::Paid);
    assert_eq!(s.ajo.get_passport(&members[1]).paid_on_time, 1);
    assert_eq!(s.ajo.get_passport(&uncle).paid_for_others, 1);
    assert_err!(s.ajo.try_contribute(&id, &members[1]), Error::AlreadyPaid);
}

#[test]
fn swap_turns_in_future_rounds() {
    let s = setup();
    let (id, m) = circle_with(&s, 4, 4, DEPOSIT);
    s.ajo.start(&id);
    for x in &m {
        s.ajo.contribute(&id, x);
    }
    s.ajo.payout(&id); // round 0 done, now round 1
    s.ajo.contribute(&id, &m[3]); // seat 3 already paid in round 1

    // seat 1 is collecting now: cannot swap
    assert_err!(s.ajo.try_request_swap(&id, &m[1], &m[3]), Error::SwapNotAllowed);
    assert_err!(s.ajo.try_request_swap(&id, &m[3], &m[3]), Error::SwapWithSelf);

    s.ajo.request_swap(&id, &m[3], &m[2]);
    assert_eq!(s.ajo.get_swaps(&id).len(), 1);
    assert_err!(s.ajo.try_accept_swap(&id, &m[1], &m[3]), Error::NoSuchSwap);
    s.ajo.accept_swap(&id, &m[2], &m[3]);

    let c = s.ajo.get_circle(&id);
    assert_eq!(c.members.get(2).unwrap(), m[3]);
    assert_eq!(c.members.get(3).unwrap(), m[2]);
    assert_eq!(s.ajo.get_member(&id, &m[3]).position, 2);
    assert_eq!(s.ajo.get_swaps(&id).len(), 0);
    // m[3]'s payment in round 1 moved with them to index 2
    let r1 = s.ajo.get_round(&id, &1);
    assert_eq!(r1.states.get(2).unwrap(), PayState::Paid);
    assert_eq!(r1.states.get(3).unwrap(), PayState::Unpaid);
    // and past rounds too
    assert_eq!(s.ajo.get_round(&id, &0).states.get(2).unwrap(), PayState::Paid);

    // finish: m[3] now collects in round 2
    for x in [&m[0], &m[1], &m[2]] {
        s.ajo.contribute(&id, x);
    }
    s.ajo.payout(&id);
    for x in &m {
        s.ajo.contribute(&id, x);
    }
    s.ajo.payout(&id);
    assert_eq!(s.ajo.get_round(&id, &2).recipient, m[3]);
    for x in &m {
        s.ajo.contribute(&id, x);
    }
    s.ajo.payout(&id);
    assert_eq!(s.ajo.get_round(&id, &3).recipient, m[2]);
    assert_eq!(s.ajo.get_circle(&id).status, Status::Completed);
}

#[test]
fn cancel_swap_and_swap_while_open() {
    let s = setup();
    let (id, m) = circle_with(&s, 3, 3, 0);
    s.ajo.request_swap(&id, &m[2], &m[0]);
    s.ajo.cancel_swap(&id, &m[2]);
    assert_eq!(s.ajo.get_swaps(&id).len(), 0);
    s.ajo.request_swap(&id, &m[2], &m[0]);
    s.ajo.accept_swap(&id, &m[0], &m[2]);
    assert_eq!(s.ajo.get_circle(&id).members.get(0).unwrap(), m[2]);
}


// ---------- "earn while you wait" with a mock Blend pool ----------

mod mockpool {
    use crate::vault::{Positions, Request, Reserve, ReserveConfig, ReserveData};
    use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env, Map, Vec};

    const S: i128 = 1_000_000_000_000;

    #[contracttype]
    enum K {
        Asset,
        Rate,
        B(Address),
    }

    #[contract]
    pub struct MockPool;

    #[contractimpl]
    impl MockPool {
        pub fn __constructor(env: Env, asset: Address) {
            env.storage().instance().set(&K::Asset, &asset);
            env.storage().instance().set(&K::Rate, &S);
        }
        /// Simulate borrowers paying interest: raise the bToken rate.
        pub fn set_rate(env: Env, rate: i128) {
            env.storage().instance().set(&K::Rate, &rate);
        }
        pub fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Positions {
            from.require_auth();
            spender.require_auth();
            let asset: Address = env.storage().instance().get(&K::Asset).unwrap();
            let rate: i128 = env.storage().instance().get(&K::Rate).unwrap();
            let t = token::Client::new(&env, &asset);
            let me = env.current_contract_address();
            let mut b: i128 = env.storage().instance().get(&K::B(from.clone())).unwrap_or(0);
            for r in requests.iter() {
                if r.request_type == 0 {
                    t.transfer(&spender, &me, &r.amount);
                    b += r.amount * S / rate;
                } else {
                    let mut burn = (r.amount * S + rate - 1) / rate;
                    let mut out = r.amount;
                    if burn > b {
                        burn = b;
                        out = b * rate / S;
                    }
                    t.transfer(&me, &to, &out);
                    b -= burn;
                }
            }
            env.storage().instance().set(&K::B(from.clone()), &b);
            Self::get_positions(env, from)
        }
        pub fn get_positions(env: Env, address: Address) -> Positions {
            let b: i128 = env.storage().instance().get(&K::B(address)).unwrap_or(0);
            let mut supply = Map::new(&env);
            supply.set(0u32, b);
            Positions { liabilities: Map::new(&env), collateral: Map::new(&env), supply }
        }
        pub fn get_reserve(env: Env, asset: Address) -> Reserve {
            let rate: i128 = env.storage().instance().get(&K::Rate).unwrap();
            Reserve {
                asset,
                config: ReserveConfig {
                    index: 0, decimals: 7, c_factor: 0, l_factor: 0, util: 0, max_util: 0,
                    r_base: 0, r_one: 0, r_two: 0, r_three: 0, reactivity: 0, supply_cap: i128::MAX, enabled: true,
                },
                data: ReserveData { d_rate: S, b_rate: rate, ir_mod: 0, b_supply: 0, d_supply: 0, backstop_credit: 0, last_time: 0 },
                scalar: 10_000_000,
            }
        }
    }
}

fn yield_setup(s: &Setup) -> Address {
    let pool = s.env.register(mockpool::MockPool, (s.token_id.clone(),));
    s.ajo.set_pool(&pool, &true);
    pool
}

fn yield_circle(s: &Setup, pool: &Address, n: u32, deposit: i128) -> (u32, std::vec::Vec<Address>) {
    let creator = funded(s);
    let id = s.ajo.create_circle(
        &creator,
        &String::from_str(&s.env, "Earning circle"),
        &s.token_id,
        &AMOUNT,
        &WEEK,
        &n,
        &deposit,
        &Some(pool.clone()),
        &None,
    );
    let mut m = std::vec![creator];
    for _ in 1..n {
        let x = funded(s);
        s.ajo.join(&id, &x, &None);
        m.push(x);
    }
    (id, m)
}

#[test]
fn yield_circle_supplies_earns_and_splits() {
    let s = setup();
    let pool = yield_setup(&s);
    let (id, m) = yield_circle(&s, &pool, 3, DEPOSIT);
    // deposits went to the pool, not the contract
    assert_eq!(s.token.balance(&s.contract), 0);
    assert_eq!(s.token.balance(&pool), DEPOSIT * 3);
    s.ajo.start(&id);
    for round in 0..3u32 {
        for x in &m {
            s.ajo.contribute(&id, x);
        }
        assert_eq!(s.token.balance(&pool), DEPOSIT * 3 + AMOUNT * 3);
        if round == 2 {
            // borrowers paid 10% interest on what is in the pool
            mockpool::MockPoolClient::new(&s.env, &pool).set_rate(&1_100_000_000_000);
            s.minter.mint(&pool, &((DEPOSIT * 3 + AMOUNT * 3) / 10));
        }
        let pot = s.ajo.payout(&id);
        assert_eq!(pot, AMOUNT * 3);
    }
    let c = s.ajo.get_circle(&id);
    assert_eq!(c.status, Status::Completed);
    // 10% interest on the 120 in the pool during the last round: 12 (minus rounding dust)
    let earned = c.yield_earned;
    assert!(earned > 11 * UNIT && earned <= 12 * UNIT, "earned {}", earned);
    let share = earned / 3;
    let mut total_back = 0;
    for x in &m {
        let mm = s.ajo.get_member(&id, x);
        assert!(mm.deposit_left >= DEPOSIT + share);
        total_back += s.ajo.withdraw_deposit(&id, x);
    }
    assert_eq!(total_back, DEPOSIT * 3 + earned);
    assert_eq!(s.token.balance(&s.contract), 0);
}

#[test]
fn yield_circle_missed_payment_still_covered() {
    let s = setup();
    let pool = yield_setup(&s);
    let (id, m) = yield_circle(&s, &pool, 2, DEPOSIT);
    s.ajo.start(&id);
    s.ajo.contribute(&id, &m[0]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    assert_eq!(s.ajo.payout(&id), AMOUNT * 2);
    assert_eq!(s.ajo.get_round(&id, &0).states.get(1).unwrap(), PayState::Covered);
    assert_eq!(s.token.balance(&m[0]), 1_000 * UNIT - DEPOSIT - AMOUNT + AMOUNT * 2);
}

#[test]
fn yield_pool_must_be_approved() {
    let s = setup();
    let pool = s.env.register(mockpool::MockPool, (s.token_id.clone(),));
    let c = funded(&s);
    assert_err!(
        s.ajo.try_create_circle(&c, &String::from_str(&s.env, "x"), &s.token_id, &AMOUNT, &WEEK, &2, &0, &Some(pool.clone()), &None),
        Error::PoolNotAllowed
    );
    s.ajo.set_pool(&pool, &true);
    assert!(s.ajo.pool_allowed(&pool));
}

#[test]
fn leave_yield_circle_refunds_from_pool() {
    let s = setup();
    let pool = yield_setup(&s);
    let (id, m) = yield_circle(&s, &pool, 3, DEPOSIT);
    s.ajo.leave(&id, &m[2]);
    assert_eq!(s.token.balance(&m[2]), 1_000 * UNIT);
    assert_eq!(s.token.balance(&pool), DEPOSIT * 2);
}

// ---------- a missed share is repaid out of the defaulter's own pot ----------

fn custom_circle(s: &Setup, n: u32, amount: i128, deposit: i128) -> (u32, std::vec::Vec<Address>) {
    let creator = funded(s);
    let id = s.ajo.create_circle(&creator, &String::from_str(&s.env, "c"), &s.token_id, &amount, &WEEK, &n, &deposit, &None, &None);
    let mut m = std::vec![creator];
    for _ in 1..n {
        let x = funded(s);
        s.ajo.join(&id, &x, &None);
        m.push(x);
    }
    (id, m)
}

#[test]
fn defaulter_does_not_profit_deposit_70_share_200() {
    let s = setup();
    let start = 1_000 * UNIT;
    let (id, m) = custom_circle(&s, 2, 200 * UNIT, 70 * UNIT);
    let (bola, ade) = (&m[0], &m[1]);
    s.ajo.start(&id);
    // round 1: Bola collects, Ade misses. Deposit covers 70, pot is short 130.
    s.ajo.contribute(&id, bola);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    s.ajo.payout(&id);
    assert_eq!(s.ajo.get_member(&id, ade).debt, 130 * UNIT);
    assert_eq!(s.ajo.get_member(&id, bola).credit, 130 * UNIT);
    // round 2: both pay, Ade collects 400 minus the 130 owed; Bola is repaid 130
    s.ajo.contribute(&id, bola);
    s.ajo.contribute(&id, ade);
    s.ajo.payout(&id);
    let r = s.ajo.get_round(&id, &1);
    assert_eq!(r.recovered, 130 * UNIT);
    assert_eq!(s.ajo.get_member(&id, ade).debt, 0);
    assert_eq!(s.ajo.get_member(&id, bola).credit, 0);
    assert_eq!(s.ajo.get_circle(&id).total_recovered, 130 * UNIT);
    s.ajo.withdraw_deposit(&id, bola);
    // nobody gains from missing, nobody loses from it
    assert_eq!(s.token.balance(bola), start);
    assert_eq!(s.token.balance(ade), start);
    assert_eq!(s.token.balance(&s.contract), 0);
}

#[test]
fn recovery_repays_several_people_in_order() {
    let s = setup();
    let start = 1_000 * UNIT;
    let (id, m) = custom_circle(&s, 3, 200 * UNIT, 0);
    s.ajo.start(&id);
    // rounds 1 and 2: the last seat pays nothing
    for round in 0..2u64 {
        s.ajo.contribute(&id, &m[0]);
        s.ajo.contribute(&id, &m[1]);
        s.env.ledger().set_timestamp(1_000_000 + WEEK * (round + 1) + round);
        s.ajo.payout(&id);
    }
    assert_eq!(s.ajo.get_member(&id, &m[2]).debt, 400 * UNIT);
    // round 3: everyone pays; the defaulter's 600 pot repays 200 to each of the others
    for x in &m {
        s.ajo.contribute(&id, x);
    }
    s.ajo.payout(&id);
    for x in &m {
        assert_eq!(s.token.balance(x), start);
        let mm = s.ajo.get_member(&id, x);
        assert_eq!((mm.debt, mm.credit), (0, 0));
    }
}

#[test]
fn default_after_collecting_stays_on_record() {
    let s = setup();
    let (id, m) = custom_circle(&s, 2, 200 * UNIT, 70 * UNIT);
    s.ajo.start(&id);
    // round 1: both pay, seat 1 collects in full
    s.ajo.contribute(&id, &m[0]);
    s.ajo.contribute(&id, &m[1]);
    s.ajo.payout(&id);
    // round 2: seat 1 stops paying. Their deposit covers 70; 130 is lost and recorded.
    s.ajo.contribute(&id, &m[1]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    s.ajo.payout(&id);
    assert_eq!(s.ajo.get_member(&id, &m[0]).debt, 130 * UNIT);
    assert_eq!(s.ajo.get_member(&id, &m[1]).credit, 130 * UNIT);
    assert_eq!(s.ajo.get_passport(&m[0]).missed, 1);
    assert_eq!(s.ajo.get_circle(&id).total_recovered, 0);
}

#[test]
fn collector_who_skips_own_round_forfeits_and_payers_are_refunded() {
    let s = setup();
    let start = 1_000 * UNIT;
    let (id, m) = custom_circle(&s, 3, 200 * UNIT, 200 * UNIT);
    s.ajo.start(&id);
    // round 1: seat 1 is collecting but does not pay; seats 2 and 3 do
    s.ajo.contribute(&id, &m[1]);
    s.ajo.contribute(&id, &m[2]);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    assert_eq!(s.ajo.payout(&id), 0);
    let r = s.ajo.get_round(&id, &0);
    assert!(r.forfeited);
    assert_eq!(r.states.get(0).unwrap(), PayState::Missed);
    // payers got their 200 back plus half of the skipper's 200 deposit each;
    // the collector got nothing and lost the deposit
    assert_eq!(s.token.balance(&m[1]), start - 200 * UNIT + 100 * UNIT);
    assert_eq!(s.token.balance(&m[2]), start - 200 * UNIT + 100 * UNIT);
    assert_eq!(s.token.balance(&m[0]), start - 200 * UNIT);
    assert_eq!(s.ajo.get_member(&id, &m[0]).deposit_left, 0);
    assert_eq!(s.ajo.get_passport(&m[0]).missed, 1);
    assert_eq!(s.ajo.get_circle(&id).round, 1);
}

#[test]
fn your_case_2_people_200_share_70_deposit_person_2_never_pays() {
    let s = setup();
    let start = 1_000 * UNIT;
    let (id, m) = custom_circle(&s, 2, 200 * UNIT, 70 * UNIT);
    let (bola, ade) = (&m[0], &m[1]);
    s.ajo.start(&id);
    // round 1: Bola pays and collects; Ade misses (his 70 deposit is used)
    s.ajo.contribute(&id, bola);
    s.env.ledger().set_timestamp(1_000_000 + WEEK);
    assert_eq!(s.ajo.payout(&id), 270 * UNIT);
    // round 2: Ade's turn, but Ade does not pay. Bola's 200 goes back to Bola.
    s.ajo.contribute(&id, bola);
    s.env.ledger().set_timestamp(1_000_000 + WEEK * 2 + 1);
    assert_eq!(s.ajo.payout(&id), 0);
    assert!(s.ajo.get_round(&id, &1).forfeited);
    s.ajo.withdraw_deposit(&id, bola);
    // the defaulter ends down his deposit; the honest member ends up by it
    assert_eq!(s.token.balance(ade), start - 70 * UNIT);
    assert_eq!(s.token.balance(bola), start + 70 * UNIT);
    assert_eq!(s.token.balance(&s.contract), 0);
}

#[test]
fn names_show_on_passport() {
    let s = setup();
    let ngozi = funded(&s);
    let name = String::from_str(&s.env, "Ngozi from Aba");
    let id = s.ajo.create_circle(&ngozi, &String::from_str(&s.env, "c"), &s.token_id, &AMOUNT, &WEEK, &3, &0, &None, &Some(name.clone()));
    assert_eq!(s.ajo.get_passport(&ngozi).name, name);
    let kofi = funded(&s);
    s.ajo.join(&id, &kofi, &Some(String::from_str(&s.env, "Kofi")));
    assert_eq!(s.ajo.get_passport(&kofi).name, String::from_str(&s.env, "Kofi"));
    // joining without a name keeps the old one
    let (id2, _) = circle_with(&s, 1, 2, 0);
    s.ajo.join(&id2, &kofi, &None);
    assert_eq!(s.ajo.get_passport(&kofi).name, String::from_str(&s.env, "Kofi"));
    s.ajo.set_name(&kofi, &String::from_str(&s.env, "Uncle Kofi"));
    assert_eq!(s.ajo.get_passport(&kofi).name, String::from_str(&s.env, "Uncle Kofi"));
    assert_err!(s.ajo.try_set_name(&kofi, &String::from_str(&s.env, "a name that is far too long for anyone")), Error::NameTooLong);
    assert_eq!(s.ajo.get_passport(&funded(&s)).name, String::from_str(&s.env, ""));
}

// ---------- money tables: run with `cargo test ledger -- --nocapture` ----------

/// Plays a circle where `skips[round]` lists the seats that do NOT pay in that round.
/// Returns, per seat: (net change in wallet, deposit taken back at the end).
fn play(n: u32, amount: i128, deposit: i128, skips: &[&[usize]]) -> std::vec::Vec<(i128, i128)> {
    let s = setup();
    let start = 1_000 * UNIT;
    let (id, m) = custom_circle(&s, n, amount, deposit);
    s.ajo.start(&id);
    let mut t = 1_000_000u64;
    for round in 0..n as usize {
        for (seat, who) in m.iter().enumerate() {
            if !skips[round].contains(&seat) {
                s.ajo.contribute(&id, who);
            }
        }
        if !skips[round].is_empty() {
            t += WEEK + 1;
            s.env.ledger().set_timestamp(t);
        }
        s.ajo.payout(&id);
    }
    let mut out = std::vec::Vec::new();
    for who in &m {
        let back = s.ajo.try_withdraw_deposit(&id, who).ok().and_then(|r| r.ok()).unwrap_or(0);
        out.push((s.token.balance(who) - start, back));
    }
    assert_eq!(s.token.balance(&s.contract), 0, "contract kept money");
    out
}

fn show(title: &str, names: &[&str], rows: &[(i128, i128)]) {
    std::println!("\n{}", title);
    for (i, (net, back)) in rows.iter().enumerate() {
        std::println!("  {:<6} net {:>8.2}   deposit back {:>7.2}", names[i], *net as f64 / 1e7, *back as f64 / 1e7);
    }
}

#[test]
fn ledger_scenarios() {
    let u = UNIT;
    let two = ["Bola", "Ade"];
    show("S1: Ade pays round 1, skips his OWN turn (round 2)", &two, &play(2, 200 * u, 70 * u, &[&[], &[1]]));
    show("S2: Ade skips round 1 AND his own turn", &two, &play(2, 200 * u, 70 * u, &[&[1], &[1]]));
    show("S3: Ade skips round 1, pays his own turn", &two, &play(2, 200 * u, 70 * u, &[&[1], &[]]));
    let three = ["Bola", "Ade", "Chidi"];
    show("S4: 3 people, Ade skips only his own turn", &three, &play(3, 200 * u, 200 * u, &[&[], &[1], &[]]));
    show("S5: 3 people, Chidi skips every round", &three, &play(3, 200 * u, 200 * u, &[&[2], &[2], &[2]]));

    // the rules, checked: whoever skips their own turn gets no deposit back and ends behind
    let s1 = play(2, 200 * u, 70 * u, &[&[], &[1]]);
    assert_eq!(s1[1].1, 0);
    assert!(s1[1].0 < 0 && s1[0].0 > 0);
    let s4 = play(3, 200 * u, 200 * u, &[&[], &[1], &[]]);
    assert_eq!(s4[1].1, 0);
    assert!(s4[1].0 < 0 && s4[0].0 > 0 && s4[2].0 > 0);
    // catching up on your own turn makes everyone even
    let s3 = play(2, 200 * u, 70 * u, &[&[1], &[]]);
    assert_eq!((s3[0].0, s3[1].0), (0, 0));
}
