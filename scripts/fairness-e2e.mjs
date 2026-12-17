// Testnet check that missing a round never pays.
// 2 people, 20 USDC a round, 7 USDC deposit (the 200 / 70 case scaled down).
// Bola collects round 1 while Ade misses; Ade collects round 2 and repays the gap from it.
// Both must end exactly where they started. Run the app first, then: node scripts/fairness-e2e.mjs
import { Account, Address, Asset, BASE_FEE, Contract, Horizon, Keypair, Networks, Operation, TransactionBuilder, authorizeEntry, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";

const APP = process.env.APP_URL || "http://localhost:3000";
const ids = JSON.parse(readFileSync("contracts.testnet.json", "utf8"));
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC = new Asset("USDC", "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56");
const U = 10_000_000n;
const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
const addr = (s) => new Address(s).toScVal();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retry = async (f, n = 6) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await sleep(3000); } } };

async function read(c, m, args) {
  const tx = new TransactionBuilder(new Account(ids.sponsor, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(new Contract(c).call(m, ...args)).setTimeout(60).build();
  return scValToNative((await retry(() => server.simulateTransaction(tx))).result.retval);
}
async function call(kp, method, args) {
  const tx = new TransactionBuilder(new Account(ids.sponsor, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(new Contract(ids.ajo).call(method, ...args)).setTimeout(120).build();
  const sim = await retry(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  const auth = [];
  for (const e of sim.result.auth ?? []) auth.push(await authorizeEntry(e, kp, sim.latestLedger + 120, Networks.TESTNET));
  const r = await retry(() => fetch(`${APP}/api/relay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ func: tx.operations[0].func.toXDR("base64"), auth: auth.map((a) => a.toXDR("base64")) }) }));
  const b = await r.json();
  if (!b.success) throw new Error(`${method}: ${b.message}`);
  return b.data.hash;
}
const bal = async (k) => BigInt(await retry(() => read(ids.blend_usdc, "balance", [addr(k.publicKey())])));
const fmt = (v) => (Number(v) / 1e7).toFixed(2);

const [bola, ade] = [Keypair.random(), Keypair.random()];
for (const p of [bola, ade]) {
  await retry(async () => { const r = await fetch(`https://friendbot.stellar.org/?addr=${p.publicKey()}`); if (!r.ok) throw new Error("friendbot"); });
  const acct = await retry(() => horizon.loadAccount(p.publicKey()));
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(60).build();
  t.sign(p);
  await retry(() => horizon.submitTransaction(t));
  const j = await (await retry(() => fetch(`${APP}/api/usdc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: p.publicKey() }) }))).json();
  if (!j.success) throw new Error("usdc: " + j.message);
}
const start = { bola: await bal(bola), ade: await bal(ade) };
console.log("start balances", fmt(start.bola), fmt(start.ade));
const h = await call(bola, "create_circle", [addr(bola.publicKey()), nativeToScVal("Fairness check", { type: "string" }), addr(ids.blend_usdc), nativeToScVal(20n * U, { type: "i128" }), nativeToScVal(60n, { type: "u64" }), u32(2), nativeToScVal(7n * U, { type: "i128" }), xdr.ScVal.scvVoid()]);
let id;
for (let i = 0; i < 15 && !id; i++) { const t = await server.getTransaction(h); if (t.status === "SUCCESS") id = Number(scValToNative(t.returnValue)); else await sleep(1000); }
console.log("circle", id);
await call(ade, "join", [u32(id), addr(ade.publicKey())]);
await call(bola, "start", [u32(id)]);
await call(bola, "contribute", [u32(id), addr(bola.publicKey())]);
console.log("Ade misses round 1; waiting for the 60 second deadline…");
await sleep(70_000);
console.log("payout 1", await call(bola, "payout", [u32(id)]));
const ma = await read(ids.ajo, "get_member", [u32(id), addr(ade.publicKey())]);
const mb = await read(ids.ajo, "get_member", [u32(id), addr(bola.publicKey())]);
console.log(`after round 1: Ade owes ${fmt(ma.debt)}, Bola is owed ${fmt(mb.credit)}`);
await call(bola, "contribute", [u32(id), addr(bola.publicKey())]);
await call(ade, "contribute", [u32(id), addr(ade.publicKey())]);
console.log("payout 2", await call(ade, "payout", [u32(id)]));
const r2 = await read(ids.ajo, "get_round", [u32(id), u32(1)]);
console.log(`round 2 pot ${fmt(r2.pot)}, taken from Ade to repay Bola: ${fmt(r2.recovered)}`);
await call(bola, "withdraw_deposit", [u32(id), addr(bola.publicKey())]);
const end = { bola: await bal(bola), ade: await bal(ade) };
console.log(`Bola net ${fmt(end.bola - start.bola)} USDC, Ade net ${fmt(end.ade - start.ade)} USDC`);
if (end.bola !== start.bola || end.ade !== start.ade) throw new Error("FAIL: someone gained or lost");
console.log("PASS: missing a round did not pay.");
