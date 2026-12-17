// Tops up the fee sponsor with Blend's TESTNET USDC from Blend's public testnet faucet.
// Turnpot then hands it to members of "earn while you wait" circles.
// usage: node scripts/fund-usdc.mjs [times]
import { Keypair, Networks, Transaction, Horizon } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const kp = Keypair.fromSecret(env.SPONSOR_SECRET);
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const times = Number(process.argv[2] || 1);
for (let i = 0; i < times; i++) {
  let r;
  for (let k = 0; k < 6 && !r; k++) {
    r = await fetch(`https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets?userId=${kp.publicKey()}`).catch(() => null);
    if (!r) await new Promise((x) => setTimeout(x, 3000));
  }
  if (!r) { console.log("faucet unreachable"); break; }
  const body = await r.text();
  if (!r.ok) { console.log("faucet error", r.status, body.slice(0, 200)); break; }
  const tx = new Transaction(body, Networks.TESTNET);
  tx.sign(kp);
  const res = await horizon.submitTransaction(tx).catch((e) => ({ error: e?.response?.data?.extras?.result_codes || e.message }));
  console.log(i + 1, res.hash || JSON.stringify(res.error));
}
const acct = await horizon.loadAccount(kp.publicKey());
for (const b of acct.balances) if (b.asset_type !== "native") console.log(b.asset_code, b.balance);
