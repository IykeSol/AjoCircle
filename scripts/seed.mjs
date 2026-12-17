// Seeds a demo circle on testnet THROUGH the app's fee-sponsoring relay, so it is
// also an end-to-end test of /api/relay. Run the app first (npm run dev), then:
//   npm run seed              (uses http://localhost:3000)
//   APP_URL=https://your-app.vercel.app npm run seed
//
// It makes 3 throwaway testnet keys (funded by Friendbot so their accounts exist),
// gets them test USDC from /api/usdc, creates a 5-minute circle, has everyone join,
// starts it and pays round 1. No XLM is spent by these keys: the sponsor pays.

import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  authorizeEntry,
  inspectAuthEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  Address,
  Asset,
  Horizon,
  Operation,
  xdr,
} from "@stellar/stellar-sdk";
import { readFileSync, existsSync } from "node:fs";

const APP = process.env.APP_URL || "http://localhost:3000";
const PASS = "Test SDF Network ; September 2015";
const RPC = "https://soroban-testnet.stellar.org";
const ids = existsSync("contracts.testnet.json") ? JSON.parse(readFileSync("contracts.testnet.json", "utf8")) : {};
const AJO = process.env.NEXT_PUBLIC_AJO_CONTRACT_ID || ids.ajo;
const USDC = process.env.NEXT_PUBLIC_BLEND_USDC || ids.blend_usdc;
const SPONSOR = process.env.NEXT_PUBLIC_SPONSOR_ADDRESS || ids.sponsor;
const server = new rpc.Server(RPC);

const u32 = (n) => nativeToScVal(n, { type: "u32" });
const addr = (s) => new Address(s).toScVal();

async function call(kp, contract, method, args) {
  const tx = new TransactionBuilder(new Account(SPONSOR, "0"), { fee: BASE_FEE, networkPassphrase: PASS })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  const auth = [];
  for (const e of sim.result.auth ?? []) {
    const who = inspectAuthEntry(e).address;
    if (who !== kp.publicKey()) throw new Error(`${method} needs auth from ${who}`);
    auth.push(await authorizeEntry(e, kp, sim.latestLedger + 120, PASS));
  }
  const res = await retry(() => fetch(`${APP}/api/relay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ func: tx.operations[0].func.toXDR("base64"), auth: auth.map((a) => a.toXDR("base64")) }),
  }));
  const body = await res.json();
  if (!body.success) throw new Error(`${method}: ${body.message || body.error}`);
  return body.data.hash;
}

async function friendbot(pk) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://friendbot.stellar.org/?addr=${pk}`);
      if (r.ok || r.status === 400) return;
      throw new Error(`friendbot ${r.status}`);
    } catch (e) {
      if (i >= 5) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

const names = ["Ngozi", "Ibrahim", "Ama", "Kofi"];
const people = names.map(() => Keypair.random());
console.log("Funding demo accounts with Friendbot…");
await Promise.all(people.map((p) => friendbot(p.publicKey())));

// regular (G) accounts need a USDC trustline; passkey accounts do not
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const retry = async (f, n = 6) => { for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 3000)); } } };
const USDC_ASSET = new Asset("USDC", "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56");
for (const [i, p] of people.entries()) {
  const acct = await retry(() => horizon.loadAccount(p.publicKey()));
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS }).addOperation(Operation.changeTrust({ asset: USDC_ASSET })).setTimeout(60).build();
  t.sign(p);
  await retry(() => horizon.submitTransaction(t));
  const r = await retry(() => fetch(`${APP}/api/usdc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: p.publicKey() }) }));
  const j = await r.json();
  if (!j.success) throw new Error(`usdc: ${j.message}`);
  console.log(`usdc    ${names[i].padEnd(8)} ${j.data.hash}`);
}

const [creator, ...rest] = people;
const unit = 10_000_000n;
const createHash = await call(creator, AJO, "create_circle", [
  addr(creator.publicKey()),
  nativeToScVal("Demo: Ariaria Market Ajo", { type: "string" }),
  addr(USDC),
  nativeToScVal(20n * unit, { type: "i128" }),
  nativeToScVal(300n, { type: "u64" }),
  u32(4),
  nativeToScVal(20n * unit, { type: "i128" }),
  xdr.ScVal.scvVoid(), // no Blend yield for this demo circle
  nativeToScVal(names[0], { type: "string" }),
]);
let id;
for (let i = 0; i < 15 && id === undefined; i++) {
  const t = await server.getTransaction(createHash);
  if (t.status === "SUCCESS") id = Number(scValToNative(t.returnValue));
  else await new Promise((r) => setTimeout(r, 1000));
}
console.log(`create  circle #${id} ${createHash}`);

for (const [i, p] of rest.entries()) {
  console.log(`join    ${names[i + 1].padEnd(8)} ${await call(p, AJO, "join", [u32(id), addr(p.publicKey()), nativeToScVal(names[i + 1], { type: "string" })])}`);
}
console.log(`start   ${await call(creator, AJO, "start", [u32(id)])}`);
for (const [i, p] of people.entries()) {
  console.log(`pay     ${names[i].padEnd(8)} ${await call(p, AJO, "contribute", [u32(id), addr(p.publicKey())])}`);
}
console.log(`payout  round 1 ${await call(creator, AJO, "payout", [u32(id)])}`);

// round 2: Kofi (seat 4) needs money sooner and swaps with Ama (seat 3)
const [ngozi, ibrahim, ama, kofi] = people;
console.log(`swap?   Kofi->Ama ${await call(kofi, AJO, "request_swap", [u32(id), addr(kofi.publicKey()), addr(ama.publicKey())])}`);
console.log(`swap ok Ama       ${await call(ama, AJO, "accept_swap", [u32(id), addr(ama.publicKey()), addr(kofi.publicKey())])}`);
// Ngozi covers Ibrahim's payment this round
console.log(`cover   Ngozi->Ibrahim ${await call(ngozi, AJO, "contribute_for", [u32(id), addr(ngozi.publicKey()), addr(ibrahim.publicKey())])}`);
console.log(`pay     Ngozi    ${await call(ngozi, AJO, "contribute", [u32(id), addr(ngozi.publicKey())])}`);
console.log(`\nDemo circle: ${APP}/c/${id}`);
