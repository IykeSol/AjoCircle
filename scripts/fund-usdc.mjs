// Stocks the fee sponsor with Blend's TESTNET USDC for "earn while you wait" circles.
// Blend's faucet gives each account its assets once, so every round makes a throwaway
// testnet account, claims its ~1,000 USDC and forwards it to the sponsor.
// The app does the same automatically when the stock runs low (lib/usdcStock.ts).
// usage: node scripts/fund-usdc.mjs [rounds]      e.g. 6 rounds ~ 6,000 USDC
import { Asset, Horizon, Keypair, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const sponsor = Keypair.fromSecret(env.SPONSOR_SECRET).publicKey();
const ISSUER = "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
const USDC = new Asset("USDC", ISSUER);
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retry = async (f, n = 6) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await sleep(3000); } } };
const usdcOf = (a) => Number(a.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === ISSUER)?.balance ?? 0);

const rounds = Number(process.argv[2] || 1);
for (let i = 0; i < rounds; i++) {
  try {
    const helper = Keypair.random();
    await retry(async () => { const r = await fetch(`https://friendbot.stellar.org/?addr=${helper.publicKey()}`); if (!r.ok) throw new Error("friendbot " + r.status); });
    const env64 = await retry(async () => { const r = await fetch(`https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets?userId=${helper.publicKey()}`); if (!r.ok) throw new Error("faucet " + r.status); return r.text(); });
    const claim = new Transaction(env64, Networks.TESTNET);
    claim.sign(helper);
    await retry(() => horizon.submitTransaction(claim));
    const acct = await retry(() => horizon.loadAccount(helper.publicKey()));
    const amount = String(usdcOf(acct));
    const pay = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.payment({ destination: sponsor, asset: USDC, amount })).setTimeout(60).build();
    pay.sign(helper);
    const res = await retry(() => horizon.submitTransaction(pay));
    console.log(`round ${i + 1}: +${amount} USDC`, res.hash);
  } catch (e) {
    console.log(`round ${i + 1} failed:`, e?.response?.data?.extras?.result_codes ? JSON.stringify(e.response.data.extras.result_codes) : e.message);
  }
}
console.log("sponsor stock:", usdcOf(await retry(() => horizon.loadAccount(sponsor))), "USDC");
