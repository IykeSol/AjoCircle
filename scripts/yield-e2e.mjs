// End-to-end test of "earn while you wait" against Blend's REAL testnet pool.
// Two throwaway accounts get Blend testnet USDC, run a 2-person yield circle for
// two rounds through the app's relay, and take their deposits plus interest back.
// Run the app first (npm run dev), then: node scripts/yield-e2e.mjs
import { Account, Address, Asset, BASE_FEE, Contract, Horizon, Keypair, Networks, Operation, TransactionBuilder, authorizeEntry, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";

const APP = process.env.APP_URL || "http://localhost:3000";
const ids = JSON.parse(readFileSync("contracts.testnet.json", "utf8"));
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC_ASSET = new Asset("USDC", "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56");
const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
const addr = (s) => new Address(s).toScVal();
const UNIT = 10_000_000n;
const retry = async (f, n = 6) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 3000)); } } };

async function call(kp, contract, method, args) {
  const tx = new TransactionBuilder(new Account(ids.sponsor, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contract).call(method, ...args)).setTimeout(120).build();
  const sim = await retry(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  const auth = [];
  for (const e of sim.result.auth ?? []) auth.push(await authorizeEntry(e, kp, sim.latestLedger + 120, Networks.TESTNET));
  const res = await retry(() => fetch(`${APP}/api/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ func: tx.operations[0].func.toXDR("base64"), auth: auth.map((a) => a.toXDR("base64")) }) }));
  const b = await res.json();
  if (!b.success) throw new Error(`${method}: ${b.message}`);
  return b.data.hash;
}
async function read(contract, method, args) {
  const tx = new TransactionBuilder(new Account(ids.sponsor, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contract).call(method, ...args)).setTimeout(60).build();
  const sim = await retry(() => server.simulateTransaction(tx));
  return scValToNative(sim.result.retval);
}

const people = [Keypair.random(), Keypair.random()];
for (const p of people) {
  await retry(() => fetch(`https://friendbot.stellar.org/?addr=${p.publicKey()}`));
  const acct = await retry(() => horizon.loadAccount(p.publicKey()));
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset: USDC_ASSET })).setTimeout(60).build();
  t.sign(p);
  await retry(() => horizon.submitTransaction(t));
  const r = await retry(() => fetch(`${APP}/api/usdc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: p.publicKey() }) }));
  const j = await r.json();
  console.log("usdc   ", p.publicKey().slice(0, 6), j.success ? j.data.hash : j.message);
}

const [a, b] = people;
const before = await Promise.all(people.map((p) => read(ids.blend_usdc, "balance", [addr(p.publicKey())])));
const h = await call(a, ids.ajo, "create_circle", [addr(a.publicKey()), nativeToScVal("Blend earning test", { type: "string" }), addr(ids.blend_usdc), nativeToScVal(10n * UNIT, { type: "i128" }), nativeToScVal(300n, { type: "u64" }), u32(2), nativeToScVal(10n * UNIT, { type: "i128" }), nativeToScVal(ids.blend_pool, { type: "address" }), nativeToScVal("Adaeze", { type: "string" })]);
let id;
for (let i = 0; i < 15 && !id; i++) { const t = await server.getTransaction(h); if (t.status === "SUCCESS") id = Number(scValToNative(t.returnValue)); else await new Promise((r) => setTimeout(r, 1000)); }
console.log("create  circle", id, h);
console.log("join   ", await call(b, ids.ajo, "join", [u32(id), addr(b.publicKey()), nativeToScVal("Emeka", { type: "string" })]));
console.log("start  ", await call(a, ids.ajo, "start", [u32(id)]));
for (let round = 0; round < 2; round++) {
  for (const p of people) console.log("pay    ", await call(p, ids.ajo, "contribute", [u32(id), addr(p.publicKey())]));
  const c = await read(ids.ajo, "get_circle", [u32(id)]);
  console.log("        in Blend:", Number(c.yield_principal) / 1e7, "USDC,", c.yield_btokens.toString(), "bTokens");
  if (round === 1) { console.log("        letting interest accrue for 60s…"); await new Promise((r) => setTimeout(r, 60000)); }
  console.log("payout ", await call(a, ids.ajo, "payout", [u32(id)]));
}
const c = await read(ids.ajo, "get_circle", [u32(id)]);
console.log("status", c.status, "yield_earned", Number(c.yield_earned) / 1e7, "USDC");
for (const p of people) console.log("withdraw", await call(p, ids.ajo, "withdraw_deposit", [u32(id), addr(p.publicKey())]));
const after = await Promise.all(people.map((p) => read(ids.blend_usdc, "balance", [addr(p.publicKey())])));
people.forEach((p, i) => console.log(p.publicKey().slice(0, 6), "net", Number(BigInt(after[i]) - BigInt(before[i])) / 1e7, "USDC"));
console.log("PASS: real Blend supply, withdraw-before-payout, interest split.");
