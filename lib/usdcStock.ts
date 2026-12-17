// SERVER ONLY. Keeps the sponsor's stock of Blend testnet USDC topped up.
// Blend's public testnet faucet gives each account its assets once, so a refill makes
// a throwaway testnet account (funded by Friendbot), claims that account's faucet
// USDC, and forwards it to the sponsor. Costs nothing; testnet only.

import { Asset, Horizon, Keypair, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

export const USDC_ISSUER = "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
const USDC = new Asset("USDC", USDC_ISSUER);
const HORIZON = "https://horizon-testnet.stellar.org";
const BLEND_FAUCET = "https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets";
export const LOW_WATER = 300; // refill when the stock falls below this many USDC

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function retry<T>(f: () => Promise<T>, n = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= n) throw e;
      await sleep(2000);
    }
  }
}

export async function stockOf(sponsor: string): Promise<number> {
  const acct = await retry(() => new Horizon.Server(HORIZON).loadAccount(sponsor));
  const b = acct.balances.find((x) => "asset_code" in x && x.asset_code === "USDC" && "asset_issuer" in x && x.asset_issuer === USDC_ISSUER);
  return b ? Number(b.balance) : 0;
}

/** One refill: about 1,000 USDC moved into the sponsor's stock. Returns the amount. */
export async function refillOnce(sponsor: string): Promise<number> {
  const horizon = new Horizon.Server(HORIZON);
  const helper = Keypair.random();
  await retry(async () => {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${helper.publicKey()}`);
    if (!r.ok) throw new Error(`friendbot ${r.status}`);
  });
  // Blend's faucet returns a transaction that adds trustlines and pays the test assets
  const envelope = await retry(async () => {
    const r = await fetch(`${BLEND_FAUCET}?userId=${helper.publicKey()}`);
    if (!r.ok) throw new Error(`blend faucet ${r.status}`);
    return r.text();
  });
  const claim = new Transaction(envelope, Networks.TESTNET);
  claim.sign(helper);
  await retry(() => horizon.submitTransaction(claim));

  const acct = await retry(() => horizon.loadAccount(helper.publicKey()));
  const got = acct.balances.find((x) => "asset_code" in x && x.asset_code === "USDC" && "asset_issuer" in x && x.asset_issuer === USDC_ISSUER);
  const amount = got ? got.balance : "0";
  if (Number(amount) <= 0) throw new Error("Blend faucet gave no USDC");
  const send = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: sponsor, asset: USDC, amount }))
    .setTimeout(60)
    .build();
  send.sign(helper);
  await retry(() => horizon.submitTransaction(send));
  return Number(amount);
}

let running = false;
/** Refill until the stock is back above `target`, at most `max` times. Safe to call often. */
export async function topUp(sponsor: string, target = LOW_WATER * 3, max = 3): Promise<number> {
  if (running) return 0;
  running = true;
  let added = 0;
  try {
    let stock = await stockOf(sponsor);
    for (let i = 0; i < max && stock < target; i++) {
      const a = await refillOnce(sponsor);
      added += a;
      stock += a;
    }
  } finally {
    running = false;
  }
  return added;
}
