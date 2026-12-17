//! "Earn while you wait": a circle's money can sit in a Blend lending pool between
//! payments. All of a yield circle's funds (deposits and contributions) are supplied
//! to the pool as they arrive, and exactly what must be paid out is withdrawn just
//! before it is paid. The contract keeps one Blend position for all circles, so each
//! circle tracks its own share of bTokens.
//!
//! Types mirror blend-capital/blend-contracts-v2 (pool/src/storage.rs, actions.rs,
//! user.rs, reserve.rs).

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contractclient, contracttype, vec, Address, Env, IntoVal, Map, Symbol, Vec,
};

pub const REQ_SUPPLY: u32 = 0;
pub const REQ_WITHDRAW: u32 = 1;
const RATE_SCALAR: i128 = 1_000_000_000_000; // b_rate has 12 decimals

#[contracttype]
#[derive(Clone, Debug)]
pub struct Request {
    pub request_type: u32,
    pub address: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Positions {
    pub liabilities: Map<u32, i128>,
    pub collateral: Map<u32, i128>,
    pub supply: Map<u32, i128>,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct ReserveConfig {
    pub index: u32,
    pub decimals: u32,
    pub c_factor: u32,
    pub l_factor: u32,
    pub util: u32,
    pub max_util: u32,
    pub r_base: u32,
    pub r_one: u32,
    pub r_two: u32,
    pub r_three: u32,
    pub reactivity: u32,
    pub supply_cap: i128,
    pub enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct ReserveData {
    pub d_rate: i128,
    pub b_rate: i128,
    pub ir_mod: i128,
    pub b_supply: i128,
    pub d_supply: i128,
    pub backstop_credit: i128,
    pub last_time: u64,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Reserve {
    pub asset: Address,
    pub config: ReserveConfig,
    pub data: ReserveData,
    pub scalar: i128,
}

#[allow(dead_code)]
#[contractclient(name = "PoolClient")]
pub trait Pool {
    fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Positions;
    fn get_positions(env: Env, address: Address) -> Positions;
    fn get_reserve(env: Env, asset: Address) -> Reserve;
}

fn supplied(env: &Env, pool: &PoolClient, idx: u32) -> i128 {
    pool.get_positions(&env.current_contract_address()).supply.get(idx).unwrap_or(0)
}

/// Supply `amount` of `token` (already held by this contract) to the pool.
/// Returns the bTokens minted.
pub fn supply(env: &Env, pool_addr: &Address, token: &Address, amount: i128) -> i128 {
    if amount <= 0 {
        return 0;
    }
    let me = env.current_contract_address();
    let pool = PoolClient::new(env, pool_addr);
    let idx = pool.get_reserve(token).config.index;
    let before = supplied(env, &pool, idx);
    // the pool pulls the tokens with token.transfer(me, pool, amount): pre-authorize it
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: token.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (me.clone(), pool_addr.clone(), amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    pool.submit(&me, &me, &me, &vec![env, Request { request_type: REQ_SUPPLY, address: token.clone(), amount }]);
    supplied(env, &pool, idx) - before
}

/// Withdraw `amount` of underlying back to this contract. Returns bTokens burned.
pub fn withdraw(env: &Env, pool_addr: &Address, token: &Address, amount: i128) -> i128 {
    if amount <= 0 {
        return 0;
    }
    let me = env.current_contract_address();
    let pool = PoolClient::new(env, pool_addr);
    let idx = pool.get_reserve(token).config.index;
    let before = supplied(env, &pool, idx);
    pool.submit(&me, &me, &me, &vec![env, Request { request_type: REQ_WITHDRAW, address: token.clone(), amount }]);
    before - supplied(env, &pool, idx)
}

/// Underlying value of `btokens` at the pool's last stored rate (rounded down).
pub fn value_of(env: &Env, pool_addr: &Address, token: &Address, btokens: i128) -> i128 {
    if btokens <= 0 {
        return 0;
    }
    let r = PoolClient::new(env, pool_addr).get_reserve(token);
    btokens.checked_mul(r.data.b_rate).map(|x| x / RATE_SCALAR).unwrap_or(0)
}

/// Check that `pool` lends `token`. Panics (via the pool) if it does not.
pub fn check_reserve(env: &Env, pool_addr: &Address, token: &Address) {
    let r = PoolClient::new(env, pool_addr).get_reserve(token);
    if !r.config.enabled {
        panic!("reserve disabled");
    }
}
