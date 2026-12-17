// Fee sponsor / relayer. Speaks the smart-account-kit relayer protocol:
//   POST { func: base64 HostFunction, auth: base64 SorobanAuthorizationEntry[] }
//   -> { success: true, data: { hash, status } } | { success: false, error, message }
//
// The sponsor account is the transaction source and pays the fee. It never signs
// anything except the envelope: any call that would need the sponsor's own
// authorization is rejected. Only these calls are allowed:
//   - any function on our Ajo contract
//   - `faucet` on our tUSDC test token
//   - deploying a passkey smart account from the approved WASM hash

import { NextResponse } from "next/server";
import {
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  inspectAuthEntry,
  humanizeEvents,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import { ACCEPTED_WASM_HASHES, AJO_ID, NETWORK_PASSPHRASE, RPC_URL, TUSDC_ID } from "@/lib/config";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_FEE_STROOPS = 50_000_000; // 5 XLM cap per transaction
const WINDOW_MS = 60_000;
const MAX_PER_IP = 30; // a whole group may share one Wi-Fi
const MAX_PER_SIGNER = 12;
const hits = new Map<string, number[]>();

function limited(key: string, max: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > max;
}

function fail(status: number, error: string, message: string, origin?: string) {
  return NextResponse.json({ success: false, error, message, origin }, { status });
}

/** The contract that raised a simulation error (first "error" diagnostic event). */
function originOf(events: unknown): string | undefined {
  try {
    const list = humanizeEvents((events ?? []) as Parameters<typeof humanizeEvents>[0]) as { contractId?: string; topics?: unknown[] }[];
    return list.find((e) => e.contractId && Array.isArray(e.topics) && e.topics[0] === "error")?.contractId;
  } catch {
    return undefined;
  }
}

type Check = { ok: true; who: string } | { ok: false; why: string };

function checkFunc(func: xdr.HostFunction): Check {
  if (func.type === "hostFunctionTypeInvokeContract") {
    const ic = func.invokeContract;
    const target = Address.fromScAddress(ic.contractAddress).toString();
    const fn = new TextDecoder().decode(ic.functionName.bytes);
    if (target === AJO_ID) return { ok: true, who: `ajo.${fn}` };
    if (target === TUSDC_ID && fn === "faucet") return { ok: true, who: "tusdc.faucet" };
    return { ok: false, why: `Calls to ${target}.${fn} are not sponsored.` };
  }
  if (func.type === "hostFunctionTypeCreateContractV2") {
    const exec = func.createContractV2.executable;
    if (exec.type !== "contractExecutableWasm") {
      return { ok: false, why: "Only passkey account deployments are sponsored." };
    }
    const hash = Buffer.from(exec.wasmHash.toBytes()).toString("hex");
    if (!ACCEPTED_WASM_HASHES.includes(hash)) return { ok: false, why: "Unknown account code." };
    return { ok: true, who: "account.deploy" };
  }
  return { ok: false, why: "Only contract calls are sponsored." };
}

function checkAuth(entries: xdr.SorobanAuthorizationEntry[], sponsor: string): string | null {
  for (const e of entries) {
    const info = inspectAuthEntry(e);
    if (!info.address) return "Source-account authorization is not allowed.";
    if (info.address === sponsor) return "The sponsor cannot be asked to authorize anything.";
  }
  return null;
}

export async function GET() {
  const secret = process.env.SPONSOR_SECRET;
  return NextResponse.json({
    ok: Boolean(secret),
    sponsor: secret ? Keypair.fromSecret(secret).publicKey() : null,
    allowed: [AJO_ID, `${TUSDC_ID}.faucet`, "passkey account deploy"],
  });
}

export async function POST(req: Request) {
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) return fail(500, "UNAUTHORIZED", "Fee sponsor is not configured (SPONSOR_SECRET).");
  const sponsor = Keypair.fromSecret(secret);

  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  if (limited(`ip:${ip}`, MAX_PER_IP)) return fail(429, "POOL_CAPACITY", "Too many requests. Wait a minute and try again.");

  let body: { func?: string; auth?: string[]; xdr?: string };
  try {
    body = await req.json();
  } catch {
    return fail(400, "INVALID_PARAMS", "Body must be JSON.");
  }
  if (body.xdr) return fail(400, "INVALID_PARAMS", "Signed envelopes are not accepted. Send { func, auth }.");
  if (typeof body.func !== "string" || !Array.isArray(body.auth) || body.auth.length > 8) {
    return fail(400, "INVALID_PARAMS", "Expected { func, auth[] }.");
  }

  let func: xdr.HostFunction;
  let auth: xdr.SorobanAuthorizationEntry[];
  try {
    func = xdr.HostFunction.fromXDR(body.func, "base64");
    auth = body.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"));
  } catch {
    return fail(400, "INVALID_XDR", "Could not read the transaction.");
  }

  const check = checkFunc(func);
  if (!check.ok) return fail(403, "UNAUTHORIZED", check.why);
  const badAuth = checkAuth(auth, sponsor.publicKey());
  if (badAuth) return fail(403, "UNAUTHORIZED", badAuth);

  // per-signer limit too
  for (const e of auth) {
    const who = inspectAuthEntry(e).address!;
    if (limited(`addr:${who}`, MAX_PER_SIGNER)) return fail(429, "POOL_CAPACITY", "Too many requests for this account. Wait a minute.");
  }

  const server = new rpc.Server(RPC_URL);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const account = await server.getAccount(sponsor.publicKey());
      const tx = new TransactionBuilder(account, { fee: "100000", networkPassphrase: NETWORK_PASSPHRASE })
        .addOperation(Operation.invokeHostFunction({ func, auth }))
        .setTimeout(60)
        .build();

      const sim = await server.simulateTransaction(tx);
      if (rpc.Api.isSimulationError(sim)) {
        return fail(400, "SIMULATION_FAILED", sim.error, originOf(sim.events));
      }
      const prepared = rpc.assembleTransaction(tx, sim).build();

      // re-check: simulation must not have added any authorization for the sponsor
      const op = prepared.operations[0] as Operation.InvokeHostFunction;
      const bad = checkAuth(op.auth ?? [], sponsor.publicKey());
      if (bad) return fail(403, "UNAUTHORIZED", bad);
      if (Number(prepared.fee) > MAX_FEE_STROOPS) {
        return fail(400, "FEE_LIMIT_EXCEEDED", `That transaction is too expensive to sponsor (${prepared.fee} stroops).`);
      }

      prepared.sign(sponsor);
      const sent = await server.sendTransaction(prepared);
      if (sent.status === "TRY_AGAIN_LATER") {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      if (sent.status === "ERROR") {
        const code = String((sent.errorResult?.result as { type?: string } | undefined)?.type ?? "error");
        if (code === "txBadSeq") continue;
        return fail(400, "ONCHAIN_FAILED", `Rejected by the network (${code}).`);
      }

      // wait for the result, up to ~30s
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        const got = await server.getTransaction(sent.hash);
        if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
          return NextResponse.json({ success: true, data: { hash: sent.hash, status: "SUCCESS", what: check.who } });
        }
        if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
          return fail(400, "ONCHAIN_FAILED", `Transaction failed on-chain (${sent.hash}).`);
        }
      }
      return NextResponse.json({ success: true, data: { hash: sent.hash, status: "PENDING", what: check.who } });
    } catch (e) {
      if (attempt === 2) return fail(502, "ONCHAIN_FAILED", e instanceof Error ? e.message : "Relay failed");
    }
  }
  return fail(503, "POOL_CAPACITY", "Network is busy. Try again.");
}
