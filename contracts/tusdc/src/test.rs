#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};

#[test]
fn faucet_cooldown() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000_000);
    let id = env.register(TestUsdc, (Address::generate(&env),));
    let token = TestUsdcClient::new(&env, &id);
    let a = Address::generate(&env);
    token.faucet(&a);
    assert_eq!(token.balance(&a), FAUCET_AMOUNT);
    assert!(token.try_faucet(&a).is_err());
    env.ledger().set_timestamp(1_000_000 + FAUCET_COOLDOWN_SECS);
    token.faucet(&a);
    assert_eq!(token.balance(&a), FAUCET_AMOUNT * 2);
}

#[test]
fn transfer_and_metadata() {
    let env = Env::default();
    env.mock_all_auths();
    let id = env.register(TestUsdc, (Address::generate(&env),));
    let token = TestUsdcClient::new(&env, &id);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    token.mint(&a, &100);
    token.transfer(&a, &b, &40);
    assert_eq!(token.balance(&a), 60);
    assert_eq!(token.balance(&b), 40);
    assert!(token.try_transfer(&a, &b, &1000).is_err());
    assert_eq!(token.decimals(), 7);
}
