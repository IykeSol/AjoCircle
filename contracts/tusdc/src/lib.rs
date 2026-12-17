#![no_std]
//! tUSDC: a TEST stablecoin for Turnpot (deployed name: AjoCircle) on Stellar testnet. It has no value.
//!
//! It follows the standard token call shapes (balance, transfer, decimals, name,
//! symbol, approve, allowance, transfer_from, burn) so the Ajo contract can use
//! `soroban_sdk::token::Client`. Anyone can call `faucet` to get test funds, with a
//! cooldown per address. Balances live in contract storage, so no trustline is
//! needed for G-accounts or passkey smart accounts (C-addresses).

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env, MuxedAddress, String,
};

pub const DECIMALS: u32 = 7;
pub const FAUCET_AMOUNT: i128 = 500 * 10_000_000; // 500 tUSDC
pub const FAUCET_COOLDOWN_SECS: u64 = 300; // 5 minutes

const DAY_LEDGERS: u32 = 17_280;
const BUMP_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const BUMP_TO: u32 = 120 * DAY_LEDGERS;

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    Balance(Address),
    Allowance(Address, Address),
    LastClaim(Address),
}

#[contracttype]
#[derive(Clone)]
pub struct AllowanceValue {
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TokenError {
    NegativeAmount = 1,
    InsufficientBalance = 2,
    InsufficientAllowance = 3,
    FaucetCooldown = 4,
    Overflow = 5,
}

#[contractevent(topics = ["transfer"], data_format = "single-value")]
pub struct Transfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["mint"], data_format = "single-value")]
pub struct Mint {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["burn"], data_format = "single-value")]
pub struct Burn {
    #[topic]
    pub from: Address,
    pub amount: i128,
}

#[contract]
pub struct TestUsdc;

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(BUMP_THRESHOLD, BUMP_TO);
}

fn read_balance(env: &Env, id: &Address) -> i128 {
    let key = Key::Balance(id.clone());
    match env.storage().persistent().get::<_, i128>(&key) {
        Some(b) => {
            env.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP_TO);
            b
        }
        None => 0,
    }
}

fn write_balance(env: &Env, id: &Address, amount: i128) {
    let key = Key::Balance(id.clone());
    env.storage().persistent().set(&key, &amount);
    env.storage().persistent().extend_ttl(&key, BUMP_THRESHOLD, BUMP_TO);
}

fn check_nonneg(env: &Env, amount: i128) {
    if amount < 0 {
        panic_with_error!(env, TokenError::NegativeAmount);
    }
}

fn add_balance(env: &Env, id: &Address, amount: i128) {
    let b = read_balance(env, id);
    let nb = b
        .checked_add(amount)
        .unwrap_or_else(|| panic_with_error!(env, TokenError::Overflow));
    write_balance(env, id, nb);
}

fn sub_balance(env: &Env, id: &Address, amount: i128) {
    let b = read_balance(env, id);
    if b < amount {
        panic_with_error!(env, TokenError::InsufficientBalance);
    }
    write_balance(env, id, b - amount);
}

fn move_funds(env: &Env, from: &Address, to: &Address, amount: i128) {
    check_nonneg(env, amount);
    sub_balance(env, from, amount);
    add_balance(env, to, amount);
    Transfer { from: from.clone(), to: to.clone(), amount }.publish(env);
}

fn spend_allowance(env: &Env, from: &Address, spender: &Address, amount: i128) {
    let key = Key::Allowance(from.clone(), spender.clone());
    let a: AllowanceValue = env
        .storage()
        .temporary()
        .get(&key)
        .unwrap_or(AllowanceValue { amount: 0, expiration_ledger: 0 });
    let live = if a.expiration_ledger < env.ledger().sequence() { 0 } else { a.amount };
    if live < amount {
        panic_with_error!(env, TokenError::InsufficientAllowance);
    }
    env.storage().temporary().set(
        &key,
        &AllowanceValue { amount: live - amount, expiration_ledger: a.expiration_ledger },
    );
}

#[contractimpl]
impl TestUsdc {
    pub fn __constructor(env: Env, admin: Address) {
        env.storage().instance().set(&Key::Admin, &admin);
        bump_instance(&env);
    }

    /// Free test funds. Anyone can call it for any address, once per cooldown.
    pub fn faucet(env: Env, to: Address) -> i128 {
        bump_instance(&env);
        let now = env.ledger().timestamp();
        let key = Key::LastClaim(to.clone());
        if let Some(last) = env.storage().temporary().get::<_, u64>(&key) {
            if now < last.saturating_add(FAUCET_COOLDOWN_SECS) {
                panic_with_error!(&env, TokenError::FaucetCooldown);
            }
        }
        env.storage().temporary().set(&key, &now);
        env.storage().temporary().extend_ttl(&key, DAY_LEDGERS, DAY_LEDGERS);
        add_balance(&env, &to, FAUCET_AMOUNT);
        Mint { to, amount: FAUCET_AMOUNT }.publish(&env);
        FAUCET_AMOUNT
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        check_nonneg(&env, amount);
        let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
        admin.require_auth();
        bump_instance(&env);
        add_balance(&env, &to, amount);
        Mint { to, amount }.publish(&env);
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        bump_instance(&env);
        read_balance(&env, &id)
    }

    pub fn transfer(env: Env, from: Address, to: MuxedAddress, amount: i128) {
        from.require_auth();
        bump_instance(&env);
        move_funds(&env, &from, &to.address(), amount);
    }

    pub fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        spender.require_auth();
        bump_instance(&env);
        check_nonneg(&env, amount);
        spend_allowance(&env, &from, &spender, amount);
        move_funds(&env, &from, &to, amount);
    }

    pub fn approve(env: Env, from: Address, spender: Address, amount: i128, expiration_ledger: u32) {
        from.require_auth();
        check_nonneg(&env, amount);
        bump_instance(&env);
        let key = Key::Allowance(from, spender);
        env.storage()
            .temporary()
            .set(&key, &AllowanceValue { amount, expiration_ledger });
        let live = expiration_ledger.saturating_sub(env.ledger().sequence());
        if live > 0 {
            env.storage().temporary().extend_ttl(&key, live, live);
        }
    }

    pub fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        let a: Option<AllowanceValue> = env.storage().temporary().get(&Key::Allowance(from, spender));
        match a {
            Some(a) if a.expiration_ledger >= env.ledger().sequence() => a.amount,
            _ => 0,
        }
    }

    pub fn burn(env: Env, from: Address, amount: i128) {
        from.require_auth();
        check_nonneg(&env, amount);
        sub_balance(&env, &from, amount);
        Burn { from, amount }.publish(&env);
    }

    pub fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    pub fn name(env: Env) -> String {
        String::from_str(&env, "Test USDC (AjoCircle, no value)")
    }

    pub fn symbol(env: Env) -> String {
        String::from_str(&env, "tUSDC")
    }
}

#[cfg(test)]
mod test;
