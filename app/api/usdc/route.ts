// Gives members Blend's TESTNET USDC for "earn while you wait" circles.
// The sponsor holds a stock from Blend's public testnet faucet (scripts/fund-usdc.mjs)
// and sends 100 USDC per request. Passkey accounts (C...) need no trustline;
// G accounts need a USDC trustline first.
//   POST { to } -> { success, data: { hash, amount } }

import { NextResponse, after } from "next/server";
import { Address, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { BLEND_USDC, NETWORK_PASSPHRASE, RPC_URL } from "@/lib/config";
import { LOW_WATER, stockOf, topUp } from "@/lib/usdcStock";

export const runtime = "nodejs";
export const maxDuration = 60;

const GIFT = 100n * 10_000_000n; // 100 USDC
const MAX_HOLD = 300n * 10_000_000n; // no top-up above this balance
const last = new Map<string, number>();

function fail(status: number, message: string) {
  return NextResponse.json({ success: false, message }, { status });
}

/** Stock check, e.g. for monitoring: GET /api/usdc */
export async function GET() {
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) return NextResponse.json({ ok: false });
  const sponsor = Keypair.fromSecret(secret).publicKey();
  const stock = await stockOf(sponsor).catch(() => null);
  return NextResponse.json({ ok: true, stock, refillBelow: LOW_WATER });
}

export async function POST(req: Request) {
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) return fail(500, "Sponsor is not configured.");
  const sponsor = Keypair.fromSecret(secret);
  let to: string;
  try {
    to = String((await req.json()).to);
    new Address(to);
  } catch {
    return fail(400, "Send { to: <Stellar address> }.");
  }
  const now = Date.now();
  if (now - (last.get(to) ?? 0) < 5 * 60_000) return fail(429, "You just got test USDC. Try again in 5 minutes.");

  const server = new rpc.Server(RPC_URL);
  const usdc = new Contract(BLEND_USDC);
  try {
    // never leave someone empty-handed: refill first if the stock cannot cover this gift
    const stock = await stockOf(sponsor.publicKey()).catch(() => null);
    if (stock !== null && stock < 100) await topUp(sponsor.publicKey(), LOW_WATER * 3, 1).catch(() => 0);

    // refuse to top up someone who already has plenty
    const probe = new TransactionBuilder(await server.getAccount(sponsor.publicKey()), { fee: "100", networkPassphrase: NETWORK_PASSPHRASE })
      .addOperation(usdc.call("balance", new Address(to).toScVal()))
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(probe);
    if (!rpc.Api.isSimulationError(sim) && sim.result) {
      const bal = BigInt(scValToNative(sim.result.retval));
      if (bal >= MAX_HOLD) return fail(400, "You already have enough test USDC.");
    }

    const account = await server.getAccount(sponsor.publicKey());
    const tx = new TransactionBuilder(account, { fee: "100000", networkPassphrase: NETWORK_PASSPHRASE })
      .addOperation(usdc.call("transfer", new Address(sponsor.publicKey()).toScVal(), new Address(to).toScVal(), nativeToScVal(GIFT, { type: "i128" })))
      .setTimeout(60)
      .build();
    const prepared = await server.prepareTransaction(tx);
    prepared.sign(sponsor);
    const sent = await server.sendTransaction(prepared);
    if (sent.status === "ERROR") return fail(400, "The network rejected the transfer.");
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const got = await server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        last.set(to, now);
        // top up in the background once the stock runs low
        after(async () => {
          const left = await stockOf(sponsor.publicKey()).catch(() => null);
          if (left !== null && left < LOW_WATER) await topUp(sponsor.publicKey()).catch(() => 0);
        });
        return NextResponse.json({ success: true, data: { hash: sent.hash, amount: GIFT.toString() } });
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) return fail(400, "Transfer failed on-chain.");
    }
    return NextResponse.json({ success: true, data: { hash: sent.hash, status: "PENDING" } });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/trustline/i.test(m)) return fail(400, "Your wallet needs a USDC trustline first.");
    if (/balance|insufficient/i.test(m)) return fail(503, "The test USDC stock is empty. Try again later.");
    return fail(502, m.slice(0, 200));
  }
}
