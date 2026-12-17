#![no_std]
//! Turnpot: a rotating savings circle (Ajo / Esusu / ROSCA) on Soroban.
//!
//! Every member pays `amount` each round. Each round one member, in join order,
//! receives the pot. A security deposit taken at join time covers missed
//! payments. If a deposit is too small, the pot is paid short and the shortfall
//! is recorded on-chain instead of reverting, so one missing member can never
//! freeze everybody else's money.

mod vault;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, String, Vec,
};

const DAY_LEDGERS: u32 = 17_280;
const BUMP_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const BUMP_TO: u32 = 120 * DAY_LEDGERS;

pub const MIN_MEMBERS: u32 = 2;
pub const MAX_MEMBERS: u32 = 12;
pub const MIN_PERIOD_SECS: u64 = 60;
pub const MAX_PERIOD_SECS: u64 = 366 * 24 * 60 * 60;
pub const MAX_NAME_LEN: u32 = 48;
pub const MAX_PERSON_NAME_LEN: u32 = 32;

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Active = 1,
    Completed = 2,
}

/// What happened to one member's payment in one round.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PayState {
    /// Not paid yet (round still running).
    Unpaid = 0,
    /// Paid on time by the member.
    Paid = 1,
    /// Missed, fully covered from the member's security deposit.
    Covered = 2,
    /// Missed, and the deposit could not cover all of it: the pot was paid short.
    Short = 3,
    /// Missed in a round whose collector forfeited (nobody was owed this share).
    Missed = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Circle {
    pub id: u32,
    pub name: String,
    pub creator: Address,
    pub token: Address,
    pub amount: i128,
    pub period_secs: u64,
    pub max_members: u32,
    pub deposit: i128,
    pub members: Vec<Address>,
    pub status: Status,
    pub round: u32,
    pub round_start: u64,
    pub created_at: u64,
    pub total_paid_out: i128,
    pub total_shortfall: i128,
    /// Shortfall later repaid out of the defaulters' own pots.
    pub total_recovered: i128,
    /// Blend pool the waiting money is supplied to, if the circle opted in.
    pub yield_pool: Option<Address>,
    /// This circle's share of the contract's bTokens in that pool.
    pub yield_btokens: i128,
    /// Money currently supplied for this circle (in minus out).
    pub yield_principal: i128,
    /// Interest earned, set when the circle completes and split equally.
    pub yield_earned: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Round {
    pub index: u32,
    pub recipient: Address,
    pub states: Vec<PayState>,
    pub started_at: u64,
    pub deadline: u64,
    pub paid_out: bool,
    pub pot: i128,
    pub shortfall: i128,
    /// Taken from this round's recipient to repay what they owed.
    pub recovered: i128,
    /// The collector did not pay in their own round: they get nothing and
    /// everyone who paid this round was refunded.
    pub forfeited: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Member {
    pub address: Address,
    pub position: u32,
    pub deposit_left: i128,
    pub received: bool,
    pub missed: u32,
    pub paid_count: u32,
    /// Unpaid shares the deposit could not cover. Taken out of this member's own pot.
    pub debt: i128,
    /// What this member's pot was short by and has not been repaid yet.
    pub credit: i128,
}

/// A person's savings record across every circle on this contract.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Passport {
    pub address: Address,
    /// The name this person chose to show other members. Empty until set.
    pub name: String,
    pub circles_joined: u32,
    pub circles_completed: u32,
    pub paid_on_time: u32,
    pub missed: u32,
    pub pots_received: u32,
    pub paid_for_others: u32,
    pub total_saved: i128,
}

/// "Please swap your turn with mine." Waits until `to` accepts.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SwapRequest {
    pub from: Address,
    pub to: Address,
    pub created_at: u64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    Pool(Address),
    NextId,
    Circle(u32),
    Round(u32, u32),
    Member(u32, Address),
    MemberCircles(Address),
    Passport(Address),
    Swaps(u32),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidPeriod = 2,
    InvalidMemberCount = 3,
    CircleNotFound = 4,
    NotOpen = 5,
    CircleFull = 6,
    AlreadyMember = 7,
    NotCreator = 8,
    NotEnoughMembers = 9,
    NotActive = 10,
    NotMember = 11,
    AlreadyPaid = 12,
    PayoutNotDue = 13,
    NotCompleted = 14,
    NothingToWithdraw = 15,
    Overflow = 16,
    NameTooLong = 17,
    CreatorCannotLeave = 18,
    SwapNotAllowed = 19,
    NoSuchSwap = 20,
    SwapWithSelf = 21,
    PoolNotAllowed = 22,
    NotAdmin = 23,
}

// ---------- events ----------

#[contractevent(topics = ["created"])]
pub struct CircleCreated {
    #[topic]
    pub circle_id: u32,
    pub creator: Address,
    pub amount: i128,
    pub max_members: u32,
}

#[contractevent(topics = ["joined"])]
pub struct Joined {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub position: u32,
    pub deposit: i128,
}

#[contractevent(topics = ["left"])]
pub struct Left {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
}

#[contractevent(topics = ["started"])]
pub struct Started {
    #[topic]
    pub circle_id: u32,
    pub members: u32,
    pub first_deadline: u64,
}

#[contractevent(topics = ["paid"])]
pub struct Contributed {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub round: u32,
    pub amount: i128,
}

#[contractevent(topics = ["missed"])]
pub struct Missed {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub round: u32,
    pub covered: i128,
    pub shortfall: i128,
}

#[contractevent(topics = ["payout"])]
pub struct PaidOut {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub recipient: Address,
    pub round: u32,
    pub pot: i128,
    pub shortfall: i128,
}

#[contractevent(topics = ["paidfor"])]
pub struct PaidFor {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub payer: Address,
    pub round: u32,
    pub amount: i128,
}

#[contractevent(topics = ["swapask"])]
pub struct SwapAsked {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub from: Address,
    pub to: Address,
}

#[contractevent(topics = ["swapped"])]
pub struct Swapped {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub a: Address,
    pub b: Address,
    pub seat_a: u32,
    pub seat_b: u32,
}

#[contractevent(topics = ["yield"])]
pub struct YieldShared {
    #[topic]
    pub circle_id: u32,
    pub total: i128,
    pub per_member: i128,
}

#[contractevent(topics = ["repaid"])]
pub struct Repaid {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub from: Address,
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["forfeit"])]
pub struct Forfeited {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub recipient: Address,
    pub round: u32,
    pub refunded: i128,
}

#[contractevent(topics = ["refund"])]
pub struct Refunded {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub round: u32,
    pub amount: i128,
}

#[contractevent(topics = ["completed"])]
pub struct Completed {
    #[topic]
    pub circle_id: u32,
}

#[contractevent(topics = ["withdrew"])]
pub struct Withdrew {
    #[topic]
    pub circle_id: u32,
    #[topic]
    pub member: Address,
    pub amount: i128,
}

// ---------- storage helpers ----------

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP_TO);
}

fn bump(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, BUMP_THRESHOLD, BUMP_TO);
}

fn load_circle(env: &Env, id: u32) -> Circle {
    let key = Key::Circle(id);
    let c: Circle = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| panic_with_error!(env, Error::CircleNotFound));
    bump(env, &key);
    c
}

fn save_circle(env: &Env, c: &Circle) {
    let key = Key::Circle(c.id);
    env.storage().persistent().set(&key, c);
    bump(env, &key);
}

fn load_round(env: &Env, id: u32, idx: u32) -> Round {
    let key = Key::Round(id, idx);
    let r: Round = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| panic_with_error!(env, Error::NotActive));
    bump(env, &key);
    r
}

fn save_round(env: &Env, id: u32, r: &Round) {
    let key = Key::Round(id, r.index);
    env.storage().persistent().set(&key, r);
    bump(env, &key);
}

fn load_member(env: &Env, id: u32, who: &Address) -> Member {
    let key = Key::Member(id, who.clone());
    let m: Member = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| panic_with_error!(env, Error::NotMember));
    bump(env, &key);
    m
}

fn save_member(env: &Env, id: u32, m: &Member) {
    let key = Key::Member(id, m.address.clone());
    env.storage().persistent().set(&key, m);
    bump(env, &key);
}

fn add_member_circle(env: &Env, who: &Address, id: u32) {
    let key = Key::MemberCircles(who.clone());
    let mut list: Vec<u32> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    if !list.contains(id) {
        list.push_back(id);
    }
    env.storage().persistent().set(&key, &list);
    bump(env, &key);
}

fn remove_member_circle(env: &Env, who: &Address, id: u32) {
    let key = Key::MemberCircles(who.clone());
    let list: Vec<u32> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    let mut out = Vec::new(env);
    for x in list.iter() {
        if x != id {
            out.push_back(x);
        }
    }
    env.storage().persistent().set(&key, &out);
    bump(env, &key);
}

fn load_passport(env: &Env, who: &Address) -> Passport {
    let key = Key::Passport(who.clone());
    match env.storage().persistent().get::<_, Passport>(&key) {
        Some(p) => {
            bump(env, &key);
            p
        }
        None => Passport {
            address: who.clone(),
            name: String::from_str(env, ""),
            circles_joined: 0,
            circles_completed: 0,
            paid_on_time: 0,
            missed: 0,
            pots_received: 0,
            paid_for_others: 0,
            total_saved: 0,
        },
    }
}

fn save_passport(env: &Env, p: &Passport) {
    let key = Key::Passport(p.address.clone());
    env.storage().persistent().set(&key, p);
    bump(env, &key);
}

fn load_swaps(env: &Env, id: u32) -> Vec<SwapRequest> {
    let key = Key::Swaps(id);
    let v: Vec<SwapRequest> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    v
}

fn save_swaps(env: &Env, id: u32, v: &Vec<SwapRequest>) {
    let key = Key::Swaps(id);
    if v.is_empty() {
        env.storage().persistent().remove(&key);
    } else {
        env.storage().persistent().set(&key, v);
        bump(env, &key);
    }
}

/// Drop every swap request that involves `who`.
fn drop_swaps_of(env: &Env, id: u32, who: &Address) {
    let v = load_swaps(env, id);
    let mut out = Vec::new(env);
    for r in v.iter() {
        if r.from != *who && r.to != *who {
            out.push_back(r);
        }
    }
    save_swaps(env, id, &out);
}

/// A seat can change hands only before it has collected (and before its round starts).
fn swappable(env: &Env, c: &Circle, i: u32, j: u32) {
    match c.status {
        Status::Open => {}
        Status::Active => {
            if i <= c.round || j <= c.round {
                panic_with_error!(env, Error::SwapNotAllowed);
            }
        }
        Status::Completed => panic_with_error!(env, Error::SwapNotAllowed),
    }
}

/// Put money the contract just received into the circle's Blend pool (if any).
fn vault_in(env: &Env, c: &mut Circle, amount: i128) {
    if let Some(p) = c.yield_pool.clone() {
        let b = vault::supply(env, &p, &c.token, amount);
        c.yield_btokens = add(env, c.yield_btokens, b);
        c.yield_principal = add(env, c.yield_principal, amount);
    }
}

/// Bring `amount` back from the pool so the contract can pay it out.
fn vault_out(env: &Env, c: &mut Circle, amount: i128) {
    if let Some(p) = c.yield_pool.clone() {
        let b = vault::withdraw(env, &p, &c.token, amount);
        c.yield_btokens = if c.yield_btokens > b { c.yield_btokens - b } else { 0 };
        c.yield_principal = if c.yield_principal > amount { c.yield_principal - amount } else { 0 };
    }
}

/// Withdraw everything this circle still has in the pool. Returns the amount received.
fn vault_close(env: &Env, c: &mut Circle) -> i128 {
    let p = match c.yield_pool.clone() {
        Some(p) => p,
        None => return 0,
    };
    let t = token::Client::new(env, &c.token);
    let me = env.current_contract_address();
    let before = t.balance(&me);
    // first pass uses the stored rate; the submit accrues interest, so a second
    // pass picks up what the fresh rate shows
    for _ in 0..2 {
        let v = vault::value_of(env, &p, &c.token, c.yield_btokens);
        if v > 0 {
            vault_out(env, c, v);
        }
    }
    c.yield_btokens = 0;
    c.yield_principal = 0;
    t.balance(&me) - before
}

/// Save the name a member wants others to see (on their Savings Passport).
fn set_person_name(env: &Env, who: &Address, name: &String) {
    if name.len() == 0 {
        return;
    }
    if name.len() > MAX_PERSON_NAME_LEN {
        panic_with_error!(env, Error::NameTooLong);
    }
    let mut pp = load_passport(env, who);
    pp.name = name.clone();
    save_passport(env, &pp);
}

fn add(env: &Env, a: i128, b: i128) -> i128 {
    a.checked_add(b).unwrap_or_else(|| panic_with_error!(env, Error::Overflow))
}

fn sub(env: &Env, a: i128, b: i128) -> i128 {
    a.checked_sub(b).unwrap_or_else(|| panic_with_error!(env, Error::Overflow))
}

fn new_round(env: &Env, c: &Circle, idx: u32, now: u64) -> Round {
    let mut states = Vec::new(env);
    for _ in 0..c.members.len() {
        states.push_back(PayState::Unpaid);
    }
    Round {
        index: idx,
        recipient: c.members.get(idx).unwrap(),
        states,
        started_at: now,
        deadline: now
            .checked_add(c.period_secs)
            .unwrap_or_else(|| panic_with_error!(env, Error::Overflow)),
        paid_out: false,
        pot: 0,
        shortfall: 0,
        recovered: 0,
        forfeited: false,
    }
}

fn position_of(env: &Env, c: &Circle, who: &Address) -> u32 {
    c.members
        .first_index_of(who)
        .unwrap_or_else(|| panic_with_error!(env, Error::NotMember))
}

fn do_join(env: &Env, mut c: Circle, member: Address, member_name: Option<String>) {
    let circle_id = c.id;
    if c.status != Status::Open {
        panic_with_error!(env, Error::NotOpen);
    }
    if c.members.contains(&member) {
        panic_with_error!(env, Error::AlreadyMember);
    }
    if c.members.len() >= c.max_members {
        panic_with_error!(env, Error::CircleFull);
    }
    if c.deposit > 0 {
        token::Client::new(env, &c.token).transfer(
            &member,
            &env.current_contract_address(),
            &c.deposit,
        );
        let d = c.deposit;
        vault_in(env, &mut c, d);
    }
    let position = c.members.len();
    c.members.push_back(member.clone());
    save_circle(env, &c);
    save_member(
        env,
        circle_id,
        &Member {
            address: member.clone(),
            position,
            deposit_left: c.deposit,
            received: false,
            missed: 0,
            paid_count: 0,
            debt: 0,
            credit: 0,
        },
    );
    add_member_circle(env, &member, circle_id);
    if let Some(n) = member_name {
        set_person_name(env, &member, &n);
    }
    let mut pp = load_passport(env, &member);
    pp.circles_joined += 1;
    save_passport(env, &pp);
    Joined { circle_id, member, position, deposit: c.deposit }.publish(env);
}

#[contract]
pub struct AjoContract;

#[contractimpl]
impl AjoContract {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        bump_instance(&env);
    }

    /// Admin: approve (or remove) a Blend pool for "earn while you wait" circles.
    pub fn set_pool(env: Env, pool: Address, allowed: bool) {
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap_or_else(|| panic_with_error!(&env, Error::NotAdmin));
        admin.require_auth();
        bump_instance(&env);
        if allowed {
            env.storage().instance().set(&Key::Pool(pool), &true);
        } else {
            env.storage().instance().remove(&Key::Pool(pool));
        }
    }

    pub fn pool_allowed(env: Env, pool: Address) -> bool {
        env.storage().instance().has(&Key::Pool(pool))
    }

    /// Create a circle. The creator joins it in the same call (their deposit is
    /// taken now) and is first in the payout order.
    pub fn create_circle(
        env: Env,
        creator: Address,
        name: String,
        token: Address,
        amount: i128,
        period_secs: u64,
        max_members: u32,
        deposit: i128,
        yield_pool: Option<Address>,
        member_name: Option<String>,
    ) -> u32 {
        creator.require_auth();
        bump_instance(&env);
        if amount <= 0 || deposit < 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if period_secs < MIN_PERIOD_SECS || period_secs > MAX_PERIOD_SECS {
            panic_with_error!(&env, Error::InvalidPeriod);
        }
        if max_members < MIN_MEMBERS || max_members > MAX_MEMBERS {
            panic_with_error!(&env, Error::InvalidMemberCount);
        }
        if name.len() > MAX_NAME_LEN {
            panic_with_error!(&env, Error::NameTooLong);
        }
        // the pot must fit in i128
        amount
            .checked_mul(max_members as i128)
            .unwrap_or_else(|| panic_with_error!(&env, Error::Overflow));

        if let Some(p) = &yield_pool {
            if !env.storage().instance().has(&Key::Pool(p.clone())) {
                panic_with_error!(&env, Error::PoolNotAllowed);
            }
            vault::check_reserve(&env, p, &token);
        }
        let id: u32 = env.storage().instance().get(&Key::NextId).unwrap_or(1);
        env.storage().instance().set(&Key::NextId, &(id + 1));

        let c = Circle {
            id,
            name,
            creator: creator.clone(),
            token,
            amount,
            period_secs,
            max_members,
            deposit,
            members: Vec::new(&env),
            status: Status::Open,
            round: 0,
            round_start: 0,
            created_at: env.ledger().timestamp(),
            total_paid_out: 0,
            total_shortfall: 0,
            total_recovered: 0,
            yield_pool: yield_pool.clone(),
            yield_btokens: 0,
            yield_principal: 0,
            yield_earned: 0,
        };
        save_circle(&env, &c);
        CircleCreated { circle_id: id, creator: creator.clone(), amount, max_members }.publish(&env);
        // the creator is always member #1 and receives the first pot
        do_join(&env, c, creator, member_name);
        id
    }

    /// Join an open circle. Takes the security deposit.
    /// `member_name`: optionally save the name other members will see.
    pub fn join(env: Env, circle_id: u32, member: Address, member_name: Option<String>) {
        member.require_auth();
        bump_instance(&env);
        let c = load_circle(&env, circle_id);
        do_join(&env, c, member, member_name);
    }

    /// Leave a circle that has not started yet. The deposit is refunded.
    pub fn leave(env: Env, circle_id: u32, member: Address) {
        member.require_auth();
        bump_instance(&env);
        let mut c = load_circle(&env, circle_id);
        if c.status != Status::Open {
            panic_with_error!(&env, Error::NotOpen);
        }
        if member == c.creator {
            panic_with_error!(&env, Error::CreatorCannotLeave);
        }
        let idx = position_of(&env, &c, &member);
        let m = load_member(&env, circle_id, &member);
        c.members.remove(idx);
        // re-number the positions of everyone after the leaver
        for i in idx..c.members.len() {
            let a = c.members.get(i).unwrap();
            let mut mm = load_member(&env, circle_id, &a);
            mm.position = i;
            save_member(&env, circle_id, &mm);
        }
        save_circle(&env, &c);
        env.storage().persistent().remove(&Key::Member(circle_id, member.clone()));
        remove_member_circle(&env, &member, circle_id);
        drop_swaps_of(&env, circle_id, &member);
        let mut pp = load_passport(&env, &member);
        pp.circles_joined = pp.circles_joined.saturating_sub(1);
        save_passport(&env, &pp);
        if m.deposit_left > 0 {
            vault_out(&env, &mut c, m.deposit_left);
            save_circle(&env, &c);
            token::Client::new(&env, &c.token).transfer(
                &env.current_contract_address(),
                &member,
                &m.deposit_left,
            );
        }
        Left { circle_id, member }.publish(&env);
    }

    /// Start the circle. Creator only, needs at least 2 members.
    /// Payout order is the join order.
    pub fn start(env: Env, circle_id: u32) {
        bump_instance(&env);
        let mut c = load_circle(&env, circle_id);
        c.creator.require_auth();
        if c.status != Status::Open {
            panic_with_error!(&env, Error::NotOpen);
        }
        if c.members.len() < MIN_MEMBERS {
            panic_with_error!(&env, Error::NotEnoughMembers);
        }
        let now = env.ledger().timestamp();
        c.status = Status::Active;
        c.round = 0;
        c.round_start = now;
        let r = new_round(&env, &c, 0, now);
        save_round(&env, circle_id, &r);
        save_circle(&env, &c);
        Started { circle_id, members: c.members.len(), first_deadline: r.deadline }.publish(&env);
    }

    /// Pay this round's contribution.
    pub fn contribute(env: Env, circle_id: u32, member: Address) {
        member.require_auth();
        Self::pay(&env, circle_id, member.clone(), member);
    }

    /// Pay someone else's contribution for this round (family abroad, a friend
    /// in a tight week). The member gets the on-time credit; the payer's
    /// passport records the help.
    pub fn contribute_for(env: Env, circle_id: u32, payer: Address, member: Address) {
        payer.require_auth();
        Self::pay(&env, circle_id, payer, member);
    }

    /// Pay this round's pot to its recipient. Anyone can call it once everyone
    /// has paid, or once the round's deadline has passed. Unpaid members are
    /// charged from their deposit. Returns the amount paid out.
    pub fn payout(env: Env, circle_id: u32) -> i128 {
        bump_instance(&env);
        let mut c = load_circle(&env, circle_id);
        if c.status != Status::Active {
            panic_with_error!(&env, Error::NotActive);
        }
        let mut r = load_round(&env, circle_id, c.round);
        if r.paid_out {
            // defensive: rounds advance on payout, so this should be unreachable
            panic_with_error!(&env, Error::PayoutNotDue);
        }
        let now = env.ledger().timestamp();
        let all_paid = r.states.iter().all(|s| s == PayState::Paid);
        if !all_paid && now < r.deadline {
            panic_with_error!(&env, Error::PayoutNotDue);
        }

        // The collector did not pay in their own round: no pot for them.
        // Everyone who paid gets their money back; nobody's deposit is touched,
        // because nobody is left short by this round.
        let ridx = position_of(&env, &c, &r.recipient);
        let mut paid_out_to_recipient: i128 = 0;
        if r.states.get(ridx).unwrap() == PayState::Unpaid {
            let token = token::Client::new(&env, &c.token);
            let me = env.current_contract_address();
            let mut payers: Vec<Address> = Vec::new(&env);
            for i in 0..c.members.len() {
                if r.states.get(i).unwrap() == PayState::Paid {
                    payers.push_back(c.members.get(i).unwrap());
                }
            }
            // Everyone who did not pay is charged from their deposit, as in any round.
            // (If nobody paid there is nobody to compensate, so deposits are left alone.)
            let mut charged: Vec<(Address, i128)> = Vec::new(&env);
            let mut penalty: i128 = 0;
            for i in 0..c.members.len() {
                if r.states.get(i).unwrap() != PayState::Unpaid {
                    continue;
                }
                let who = c.members.get(i).unwrap();
                let mut m = load_member(&env, circle_id, &who);
                let take = if payers.is_empty() {
                    0
                } else if m.deposit_left < c.amount {
                    m.deposit_left
                } else {
                    c.amount
                };
                m.deposit_left -= take;
                m.missed += 1;
                save_member(&env, circle_id, &m);
                let mut pp = load_passport(&env, &who);
                pp.missed += 1;
                save_passport(&env, &pp);
                r.states.set(i, PayState::Missed);
                penalty = add(&env, penalty, take);
                if take > 0 {
                    charged.push_back((who.clone(), take));
                }
                Missed { circle_id, member: who, round: c.round, covered: take, shortfall: 0 }.publish(&env);
            }
            let total = add(&env, r.pot, penalty);
            if total > 0 {
                vault_out(&env, &mut c, total);
            }
            // payers get their own money back
            for who in payers.iter() {
                token.transfer(&me, &who, &c.amount);
                Refunded { circle_id, member: who, round: c.round, amount: c.amount }.publish(&env);
            }
            // charged deposits first clear what those members still owe from earlier
            // rounds, then are shared equally between the people who paid
            let mut bonus: i128 = 0;
            for (who, take) in charged.iter() {
                let mut dm = load_member(&env, circle_id, &who);
                let mut rest = take;
                let pay = if dm.debt < rest { dm.debt } else { rest };
                dm.debt -= pay;
                save_member(&env, circle_id, &dm);
                rest -= pay;
                let mut left = pay;
                for a in c.members.iter() {
                    if left == 0 {
                        break;
                    }
                    let mut cm = load_member(&env, circle_id, &a);
                    if cm.credit > 0 {
                        let x = if cm.credit < left { cm.credit } else { left };
                        cm.credit -= x;
                        left -= x;
                        save_member(&env, circle_id, &cm);
                        token.transfer(&me, &a, &x);
                        Repaid { circle_id, from: who.clone(), to: a.clone(), amount: x }.publish(&env);
                    }
                }
                bonus = add(&env, bonus, rest + left);
            }
            if bonus > 0 {
                let n = payers.len() as i128;
                let share = bonus / n;
                let mut extra = bonus - share * n;
                for who in payers.iter() {
                    let x = share + extra;
                    extra = 0;
                    if x > 0 {
                        token.transfer(&me, &who, &x);
                        Refunded { circle_id, member: who, round: c.round, amount: x }.publish(&env);
                    }
                }
            }
            let recipient = r.recipient.clone();
            let mut rm = load_member(&env, circle_id, &recipient);
            rm.received = true; // the turn is used up
            save_member(&env, circle_id, &rm);
            r.forfeited = true;
            r.paid_out = true;
            save_round(&env, circle_id, &r);
            Forfeited { circle_id, recipient, round: c.round, refunded: total }.publish(&env);
        } else {
            // charge missing members from their deposits
            for i in 0..c.members.len() {
                if r.states.get(i).unwrap() != PayState::Unpaid {
                    continue;
                }
                let who = c.members.get(i).unwrap();
                let mut m = load_member(&env, circle_id, &who);
                let covered = if m.deposit_left >= c.amount { c.amount } else { m.deposit_left };
                let short = sub(&env, c.amount, covered);
                m.deposit_left = sub(&env, m.deposit_left, covered);
                m.missed += 1;
                m.debt = add(&env, m.debt, short);
                save_member(&env, circle_id, &m);
                let mut pp = load_passport(&env, &who);
                pp.missed += 1;
                save_passport(&env, &pp);
                r.pot = add(&env, r.pot, covered);
                r.shortfall = add(&env, r.shortfall, short);
                r.states.set(i, if short == 0 { PayState::Covered } else { PayState::Short });
                Missed { circle_id, member: who, round: c.round, covered, shortfall: short }
                    .publish(&env);
            }

            let recipient = r.recipient.clone();
            let token = token::Client::new(&env, &c.token);
            let me = env.current_contract_address();

            // The recipient is owed whatever this round's pot is short.
            let mut rm = load_member(&env, circle_id, &recipient);
            rm.credit = add(&env, rm.credit, r.shortfall);
            // Settle the recipient's own debt against their own credit first.
            let net = if rm.debt < rm.credit { rm.debt } else { rm.credit };
            rm.debt -= net;
            rm.credit -= net;
            // Anything the recipient still owes comes out of their pot, so missing a
            // round never pays: the money goes to the people they shorted.
            let recover = if rm.debt < r.pot { rm.debt } else { r.pot };
            rm.debt -= recover;
            rm.received = true;
            save_member(&env, circle_id, &rm);
            r.recovered = recover;

            if r.pot > 0 {
                vault_out(&env, &mut c, r.pot);
            }
            let to_recipient = r.pot - recover;
            if to_recipient > 0 {
                token.transfer(&me, &recipient, &to_recipient);
            }
            // repay creditors in seat order
            let mut left = recover;
            for a in c.members.iter() {
                if left == 0 {
                    break;
                }
                if a == recipient {
                    continue;
                }
                let mut cm = load_member(&env, circle_id, &a);
                if cm.credit > 0 {
                    let x = if cm.credit < left { cm.credit } else { left };
                    cm.credit -= x;
                    left -= x;
                    save_member(&env, circle_id, &cm);
                    token.transfer(&me, &a, &x);
                    Repaid { circle_id, from: recipient.clone(), to: a.clone(), amount: x }.publish(&env);
                }
            }
            if left > 0 {
                // nobody left to repay (should not happen): it stays with the recipient
                token.transfer(&me, &recipient, &left);
            }
            r.paid_out = true;
            save_round(&env, circle_id, &r);

            let mut rp = load_passport(&env, &recipient);
            rp.pots_received += 1;
            save_passport(&env, &rp);

            c.total_paid_out = add(&env, c.total_paid_out, r.pot);
            c.total_shortfall = add(&env, c.total_shortfall, r.shortfall);
            c.total_recovered = add(&env, c.total_recovered, recover);
            PaidOut {
                circle_id,
                recipient,
                round: c.round,
                pot: r.pot,
                shortfall: r.shortfall,
            }
            .publish(&env);
            paid_out_to_recipient = to_recipient;
        }

        let next = c.round + 1;
        if next >= c.members.len() {
            c.status = Status::Completed;
            c.round = next;
            if c.yield_pool.is_some() {
                // bring everything home and split the interest equally
                let got = vault_close(&env, &mut c);
                let n = c.members.len() as i128;
                let mut owed: i128 = 0;
                for a in c.members.iter() {
                    owed = add(&env, owed, load_member(&env, circle_id, &a).deposit_left);
                }
                let surplus = got - owed;
                c.yield_earned = if surplus > 0 { surplus } else { 0 };
                if surplus != 0 && n > 0 {
                    let share = surplus / n;
                    let mut rest = surplus - share * n;
                    for a in c.members.iter() {
                        let mut m = load_member(&env, circle_id, &a);
                        let mut v = m.deposit_left + share + rest;
                        rest = 0;
                        if v < 0 {
                            v = 0;
                        }
                        m.deposit_left = v;
                        save_member(&env, circle_id, &m);
                    }
                    if surplus > 0 {
                        YieldShared { circle_id, total: surplus, per_member: share }.publish(&env);
                    }
                }
            }
            save_circle(&env, &c);
            for a in c.members.iter() {
                let mut pp = load_passport(&env, &a);
                pp.circles_completed += 1;
                save_passport(&env, &pp);
            }
            save_swaps(&env, circle_id, &Vec::new(&env));
            Completed { circle_id }.publish(&env);
        } else {
            c.round = next;
            c.round_start = now;
            let nr = new_round(&env, &c, next, now);
            save_round(&env, circle_id, &nr);
            save_circle(&env, &c);
        }
        paid_out_to_recipient
    }

    /// Ask another member to swap payout turns with you. Both seats must still be
    /// in the future. Replaces any earlier request you made in this circle.
    pub fn request_swap(env: Env, circle_id: u32, from: Address, to: Address) {
        from.require_auth();
        bump_instance(&env);
        if from == to {
            panic_with_error!(&env, Error::SwapWithSelf);
        }
        let c = load_circle(&env, circle_id);
        let i = position_of(&env, &c, &from);
        let j = position_of(&env, &c, &to);
        swappable(&env, &c, i, j);
        let v = load_swaps(&env, circle_id);
        let mut out = Vec::new(&env);
        for r in v.iter() {
            if r.from != from {
                out.push_back(r);
            }
        }
        out.push_back(SwapRequest { from: from.clone(), to: to.clone(), created_at: env.ledger().timestamp() });
        save_swaps(&env, circle_id, &out);
        SwapAsked { circle_id, from, to }.publish(&env);
    }

    /// Accept a swap request made to you. The two seats trade places.
    pub fn accept_swap(env: Env, circle_id: u32, member: Address, requester: Address) {
        member.require_auth();
        bump_instance(&env);
        let mut c = load_circle(&env, circle_id);
        let v = load_swaps(&env, circle_id);
        let mut found = false;
        for r in v.iter() {
            if r.from == requester && r.to == member {
                found = true;
            }
        }
        if !found {
            panic_with_error!(&env, Error::NoSuchSwap);
        }
        let i = position_of(&env, &c, &requester);
        let j = position_of(&env, &c, &member);
        swappable(&env, &c, i, j);

        c.members.set(i, member.clone());
        c.members.set(j, requester.clone());
        let mut a = load_member(&env, circle_id, &requester);
        let mut b = load_member(&env, circle_id, &member);
        a.position = j;
        b.position = i;
        save_member(&env, circle_id, &a);
        save_member(&env, circle_id, &b);
        // keep each round's pay states attached to the right person
        if c.status == Status::Active {
            for ri in 0..=c.round {
                let mut r = load_round(&env, circle_id, ri);
                let si = r.states.get(i).unwrap();
                let sj = r.states.get(j).unwrap();
                r.states.set(i, sj);
                r.states.set(j, si);
                save_round(&env, circle_id, &r);
            }
        }
        save_circle(&env, &c);
        drop_swaps_of(&env, circle_id, &requester);
        drop_swaps_of(&env, circle_id, &member);
        Swapped { circle_id, a: requester, b: member, seat_a: j, seat_b: i }.publish(&env);
    }

    /// Set or change the name other members see for you.
    pub fn set_name(env: Env, who: Address, name: String) {
        who.require_auth();
        bump_instance(&env);
        if name.len() == 0 {
            panic_with_error!(&env, Error::NameTooLong);
        }
        set_person_name(&env, &who, &name);
    }

    /// Withdraw your pending swap request, or decline one made to you.
    pub fn cancel_swap(env: Env, circle_id: u32, member: Address) {
        member.require_auth();
        bump_instance(&env);
        drop_swaps_of(&env, circle_id, &member);
    }

    pub fn get_swaps(env: Env, circle_id: u32) -> Vec<SwapRequest> {
        bump_instance(&env);
        load_swaps(&env, circle_id)
    }

    /// Savings record for anyone, across all circles. Zeros for a newcomer.
    pub fn get_passport(env: Env, who: Address) -> Passport {
        bump_instance(&env);
        load_passport(&env, &who)
    }

    /// Take back what is left of the deposit once the circle is completed.
    pub fn withdraw_deposit(env: Env, circle_id: u32, member: Address) -> i128 {
        member.require_auth();
        bump_instance(&env);
        let c = load_circle(&env, circle_id);
        if c.status != Status::Completed {
            panic_with_error!(&env, Error::NotCompleted);
        }
        let mut m = load_member(&env, circle_id, &member);
        if m.deposit_left <= 0 {
            panic_with_error!(&env, Error::NothingToWithdraw);
        }
        let amount = m.deposit_left;
        m.deposit_left = 0;
        save_member(&env, circle_id, &m);
        token::Client::new(&env, &c.token).transfer(
            &env.current_contract_address(),
            &member,
            &amount,
        );
        Withdrew { circle_id, member, amount }.publish(&env);
        amount
    }

    // ---------- reads ----------

    pub fn get_circle(env: Env, circle_id: u32) -> Circle {
        bump_instance(&env);
        load_circle(&env, circle_id)
    }

    /// Status of one round. Use `round = circle.round` for the current one.
    pub fn get_round(env: Env, circle_id: u32, round: u32) -> Round {
        bump_instance(&env);
        load_round(&env, circle_id, round)
    }

    /// Current round, or None when the circle is Open or Completed.
    pub fn get_round_status(env: Env, circle_id: u32) -> Option<Round> {
        bump_instance(&env);
        let c = load_circle(&env, circle_id);
        if c.status != Status::Active {
            return None;
        }
        Some(load_round(&env, circle_id, c.round))
    }

    pub fn get_member(env: Env, circle_id: u32, member: Address) -> Member {
        bump_instance(&env);
        load_member(&env, circle_id, &member)
    }

    pub fn get_members(env: Env, circle_id: u32) -> Vec<Member> {
        bump_instance(&env);
        let c = load_circle(&env, circle_id);
        let mut out = Vec::new(&env);
        for a in c.members.iter() {
            out.push_back(load_member(&env, circle_id, &a));
        }
        out
    }

    /// Newest first. `start` counts back from the newest id; pass 0 for the newest.
    pub fn list_circles(env: Env, start: u32, limit: u32) -> Vec<Circle> {
        bump_instance(&env);
        let next: u32 = env.storage().instance().get(&Key::NextId).unwrap_or(1);
        let mut out = Vec::new(&env);
        let newest = next.saturating_sub(1);
        let mut id = newest.saturating_sub(start);
        let lim = if limit > 50 { 50 } else { limit };
        while id >= 1 && out.len() < lim {
            if let Some(c) = env.storage().persistent().get::<_, Circle>(&Key::Circle(id)) {
                out.push_back(c);
            }
            id -= 1;
        }
        out
    }

    pub fn circles_of(env: Env, member: Address) -> Vec<u32> {
        bump_instance(&env);
        env.storage()
            .persistent()
            .get(&Key::MemberCircles(member))
            .unwrap_or(Vec::new(&env))
    }

    pub fn circle_count(env: Env) -> u32 {
        let next: u32 = env.storage().instance().get(&Key::NextId).unwrap_or(1);
        next - 1
    }
}

impl AjoContract {
    fn pay(env: &Env, circle_id: u32, payer: Address, member: Address) {
        bump_instance(env);
        let mut c = load_circle(env, circle_id);
        if c.status != Status::Active {
            panic_with_error!(env, Error::NotActive);
        }
        let idx = position_of(env, &c, &member);
        let mut r = load_round(env, circle_id, c.round);
        if r.states.get(idx).unwrap() != PayState::Unpaid {
            panic_with_error!(env, Error::AlreadyPaid);
        }
        token::Client::new(env, &c.token).transfer(&payer, &env.current_contract_address(), &c.amount);
        if c.yield_pool.is_some() {
            let a = c.amount;
            vault_in(env, &mut c, a);
            save_circle(env, &c);
        }
        r.states.set(idx, PayState::Paid);
        r.pot = add(env, r.pot, c.amount);
        save_round(env, circle_id, &r);
        let mut m = load_member(env, circle_id, &member);
        m.paid_count += 1;
        save_member(env, circle_id, &m);

        let mut pp = load_passport(env, &member);
        pp.paid_on_time += 1;
        pp.total_saved = add(env, pp.total_saved, c.amount);
        save_passport(env, &pp);
        if payer != member {
            let mut hp = load_passport(env, &payer);
            hp.paid_for_others += 1;
            save_passport(env, &hp);
            PaidFor { circle_id, member: member.clone(), payer, round: c.round, amount: c.amount }.publish(env);
        }
        Contributed { circle_id, member, round: c.round, amount: c.amount }.publish(env);
    }
}

#[cfg(test)]
mod test;
