"use client";
// Talks to the Ajo contract and the test USDC token through Stellar's public testnet RPC.
// Reads are simulations. Writes are simulated here, the user signs only their own
// authorization entry, and /api/relay pays the fee and submits.

import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  inspectAuthEntry,
  humanizeEvents,
  xdr,
} from "@stellar/stellar-sdk";
import { AJO_ID, BLEND_POOL, BLEND_USDC, NETWORK_PASSPHRASE, RPC_URL, SPONSOR_PUBLIC, TUSDC_ID } from "./config";

export const server = new rpc.Server(RPC_URL);

export enum Status {
  Open = 0,
  Active = 1,
  Completed = 2,
}
export enum PayState {
  Unpaid = 0,
  Paid = 1,
  Covered = 2,
  Short = 3,
  Missed = 4,
}

export type Circle = {
  id: number;
  name: string;
  creator: string;
  token: string;
  amount: bigint;
  period_secs: bigint;
  max_members: number;
  deposit: bigint;
  members: string[];
  status: Status;
  round: number;
  round_start: bigint;
  created_at: bigint;
  total_paid_out: bigint;
  total_shortfall: bigint;
  total_recovered: bigint;
  yield_pool: string | null;
  yield_btokens: bigint;
  yield_principal: bigint;
  yield_earned: bigint;
};

/** The token's short name for amounts in this circle. */
export const unitOf = (c: { token: string }) => (c.token === BLEND_USDC ? "USDC" : "tUSDC");

export type Round = {
  index: number;
  recipient: string;
  states: PayState[];
  started_at: bigint;
  deadline: bigint;
  paid_out: boolean;
  pot: bigint;
  shortfall: bigint;
  recovered: bigint;
  forfeited: boolean;
};

export type Member = {
  address: string;
  position: number;
  deposit_left: bigint;
  received: boolean;
  missed: number;
  paid_count: number;
  debt: bigint;
  credit: bigint;
};

export type Passport = {
  address: string;
  name: string;
  circles_joined: number;
  circles_completed: number;
  paid_on_time: number;
  missed: number;
  pots_received: number;
  paid_for_others: number;
  total_saved: bigint;
};

export type SwapRequest = { from: string; to: string; created_at: bigint };

export type Signer = {
  kind: "passkey" | "freighter";
  address: string;
  /** Sign one Soroban authorization entry for `address`. */
  signAuth: (entry: xdr.SorobanAuthorizationEntry, validUntilLedger: number) => Promise<xdr.SorobanAuthorizationEntry>;
};

const ERRORS: Record<number, string> = {
  1: "That amount is not valid.",
  2: "That period is not allowed.",
  3: "A circle needs between 2 and 12 people.",
  4: "We could not find that circle.",
  5: "This circle has already started, so it cannot take new members.",
  6: "This circle is full.",
  7: "You are already in this circle.",
  8: "Only the person who created the circle can do that.",
  9: "You need at least 2 people to start.",
  10: "This circle is not running right now.",
  11: "You are not a member of this circle.",
  12: "You have already paid for this round.",
  13: "Not yet. The pot is paid when everyone has paid or the round time runs out.",
  14: "Deposits come back once the last round is paid out.",
  15: "There is no deposit left to take back.",
  16: "Those numbers are too large.",
  17: "That name is too long. Keep it under 48 letters.",
  18: "The creator cannot leave their own circle.",
  19: "Only turns that have not started yet can be swapped.",
  20: "That swap request is no longer open.",
  21: "You cannot swap with yourself.",
  22: "That savings pool is not approved.",
};
const TOKEN_ERRORS: Record<number, string> = {
  1: "Amounts cannot be negative.",
  2: "Not enough tUSDC for this older circle. Tap “Get test tUSDC” on the circle page.",
  3: "Not allowed to spend that much.",
  4: "You just got test tUSDC. Try the tap again in 5 minutes.",
};

export class FriendlyError extends Error {}

// Errors from the Stellar Asset Contract (used for Blend's testnet USDC)
const SAC_ERRORS: Record<number, string> = {
  10: "Not enough test USDC for this. Tap “Get 100 test USDC” on your dashboard, then try again.",
  13: "This wallet cannot hold USDC yet (it needs a USDC trustline).",
};

/** A failed simulation, with the contract that actually raised the error. */
export class SimError extends Error {
  constructor(message: string, public origin?: string, public detail?: string) {
    super(message);
  }
}

/** Which contract raised the error: the first "error" diagnostic event names it. */
function errorOrigin(events: unknown): { contract?: string; detail?: string } {
  try {
    const list = humanizeEvents((events ?? []) as Parameters<typeof humanizeEvents>[0]) as {
      contractId?: string;
      topics?: unknown[];
      data?: unknown;
    }[];
    const first = list.find((e) => e.contractId && Array.isArray(e.topics) && e.topics[0] === "error");
    if (!first) return {};
    const d = Array.isArray(first.data) ? first.data[0] : first.data;
    return { contract: first.contractId, detail: typeof d === "string" ? d : undefined };
  } catch {
    return {};
  }
}

export function friendly(raw: unknown, contract: "ajo" | "token" = "ajo"): FriendlyError {
  if (raw instanceof FriendlyError) return raw;
  const msg = raw instanceof Error ? raw.message : String(raw);
  const origin = raw instanceof SimError ? raw.origin : undefined;
  const m = msg.match(/Error\(Contract, #(\d+)\)/);
  if (m) {
    const code = Number(m[1]);
    // read the code against the contract that raised it, not the one we called
    if (origin === TUSDC_ID && TOKEN_ERRORS[code]) return new FriendlyError(TOKEN_ERRORS[code]);
    if (origin === BLEND_USDC && SAC_ERRORS[code]) return new FriendlyError(SAC_ERRORS[code]);
    if (origin === BLEND_POOL) {
      return new FriendlyError(`Blend's savings pool refused this right now (code ${code}). Try again later, or make a circle without earning.`);
    }
    if (origin && origin !== AJO_ID && origin !== TUSDC_ID) {
      return new FriendlyError(`Another contract refused this (code ${code}). Please try again.`);
    }
    const table = contract === "token" || origin === TUSDC_ID ? TOKEN_ERRORS : ERRORS;
    if (table[code]) return new FriendlyError(table[code]);
  }
  if (/NotAllowedError|cancel|denied|reject/i.test(msg)) return new FriendlyError("You cancelled the request.");
  return new FriendlyError(msg.length > 220 ? msg.slice(0, 220) + "…" : msg);
}

function buildTx(contractId: string, method: string, args: xdr.ScVal[]) {
  // sequence is irrelevant: the relay rebuilds with the sponsor's live sequence
  const source = new Account(SPONSOR_PUBLIC, "0");
  return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(120)
    .build();
}

async function simulate(contractId: string, method: string, args: xdr.ScVal[]) {
  const tx = buildTx(contractId, method, args);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const o = errorOrigin(sim.events);
    throw new SimError(sim.error, o.contract, o.detail);
  }
  return { tx, sim: sim as rpc.Api.SimulateTransactionSuccessResponse };
}

async function read<T>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
  const { sim } = await simulate(contractId, method, args);
  return scValToNative(sim.result!.retval) as T;
}

// ---------- arg helpers ----------
export const a = {
  addr: (s: string) => new Address(s).toScVal(),
  u32: (n: number) => nativeToScVal(n, { type: "u32" }),
  u64: (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" }),
  i128: (n: bigint) => nativeToScVal(n, { type: "i128" }),
  str: (s: string) => nativeToScVal(s, { type: "string" }),
};

function normCircle(c: Circle): Circle {
  return {
    ...c,
    id: Number(c.id),
    round: Number(c.round),
    max_members: Number(c.max_members),
    status: Number(c.status),
    yield_pool: c.yield_pool ?? null,
    yield_btokens: BigInt(c.yield_btokens ?? 0),
    yield_principal: BigInt(c.yield_principal ?? 0),
    yield_earned: BigInt(c.yield_earned ?? 0),
    total_recovered: BigInt(c.total_recovered ?? 0),
  };
}
function normRound(r: Round): Round {
  return { ...r, index: Number(r.index), states: r.states.map(Number), recovered: BigInt(r.recovered ?? 0), forfeited: Boolean(r.forfeited) };
}

const optStr = (v?: string | null) => (v && v.trim() ? a.str(v.trim().slice(0, 32)) : xdr.ScVal.scvVoid());

/** Show a person's chosen name if they set one, else a short address. */
export function nameOf(addr: string, passports?: Record<string, { name?: string } | undefined>, me?: string | null): string {
  if (me && addr === me) return "You";
  const n = passports?.[addr]?.name;
  return n && n.trim() ? n : `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

// ---------- reads ----------
export const ajo = {
  getCircle: async (id: number) => normCircle(await read<Circle>(AJO_ID, "get_circle", [a.u32(id)])),
  getRound: async (id: number, round: number) => normRound(await read<Round>(AJO_ID, "get_round", [a.u32(id), a.u32(round)])),
  getRoundStatus: async (id: number) => {
    const r = await read<Round | null>(AJO_ID, "get_round_status", [a.u32(id)]);
    return r ? normRound(r) : null;
  },
  getMembers: async (id: number) =>
    (await read<Member[]>(AJO_ID, "get_members", [a.u32(id)])).map((m) => ({
      ...m,
      position: Number(m.position),
      missed: Number(m.missed),
      paid_count: Number(m.paid_count),
      debt: BigInt(m.debt ?? 0),
      credit: BigInt(m.credit ?? 0),
    })),
  listCircles: async (start = 0, limit = 20) =>
    (await read<Circle[]>(AJO_ID, "list_circles", [a.u32(start), a.u32(limit)])).map(normCircle),
  circlesOf: async (who: string) => (await read<number[]>(AJO_ID, "circles_of", [a.addr(who)])).map(Number),
  passport: async (who: string): Promise<Passport> => {
    const p = await read<Passport>(AJO_ID, "get_passport", [a.addr(who)]);
    return {
      ...p,
      circles_joined: Number(p.circles_joined),
      circles_completed: Number(p.circles_completed),
      paid_on_time: Number(p.paid_on_time),
      missed: Number(p.missed),
      pots_received: Number(p.pots_received),
      paid_for_others: Number(p.paid_for_others),
      total_saved: BigInt(p.total_saved),
    };
  },
  swaps: async (id: number) => read<SwapRequest[]>(AJO_ID, "get_swaps", [a.u32(id)]),
  balanceOf: async (token: string, who: string) => BigInt(await read<bigint>(token, "balance", [a.addr(who)])),
  /** Blend reserve for USDC: current bToken rate and an estimate of the supply APR. */
  blendReserve: async () => {
    const [r, cfg] = await Promise.all([
      read<BlendReserve>(BLEND_POOL, "get_reserve", [a.addr(BLEND_USDC)]),
      read<{ bstop_rate: number }>(BLEND_POOL, "get_config"),
    ]);
    return { bRate: BigInt(r.data.b_rate), apr: supplyApr(r, Number(cfg.bstop_rate)) };
  },
  /** Test USDC balance: the one money new circles use. */
  balance: async (who: string) => BigInt(await read<bigint>(BLEND_USDC, "balance", [a.addr(who)])),
};

type BlendReserve = {
  config: { util: number; r_base: number; r_one: number; r_two: number; r_three: number };
  data: { b_rate: bigint; d_rate: bigint; b_supply: bigint; d_supply: bigint; ir_mod: bigint };
};

/** Blend v2 interest curve: estimated yearly rate earned by suppliers (0.19 = 19%). */
function supplyApr(r: BlendReserve, bstopRate: number): number {
  const S7 = 1e7;
  const supplied = Number(r.data.b_supply) * Number(r.data.b_rate);
  const borrowed = Number(r.data.d_supply) * Number(r.data.d_rate);
  if (supplied <= 0) return 0;
  const u = borrowed / supplied;
  const target = Number(r.config.util) / S7;
  const base = Number(r.config.r_base) / S7;
  const one = Number(r.config.r_one) / S7;
  const two = Number(r.config.r_two) / S7;
  const three = Number(r.config.r_three) / S7;
  const mod = Number(r.data.ir_mod) / S7;
  let borrow: number;
  if (u <= target) borrow = mod * (base + (u / target) * one);
  else if (u <= 0.95) borrow = mod * (base + one + ((u - target) / (0.95 - target)) * two);
  else borrow = mod * (base + one + two) + ((u - 0.95) / 0.05) * three;
  return borrow * u * (1 - bstopRate / S7);
}

/** Interest a yield circle has earned so far, at the pool's latest stored rate. */
export function interestSoFar(c: Circle, bRate: bigint): bigint {
  if (!c.yield_pool) return 0n;
  const value = (BigInt(c.yield_btokens) * bRate) / 1_000_000_000_000n;
  const v = value - BigInt(c.yield_principal);
  return v > 0n ? v : 0n;
}

export async function getUsdc(to: string): Promise<TxResult> {
  const res = await fetch("/api/usdc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to }) });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new FriendlyError(body?.message || "Could not send test USDC.");
  return { hash: body.data.hash };
}

// ---------- writes ----------
export type TxResult = { hash: string };

export async function invoke(
  signer: Signer | null,
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  onStep?: (s: "simulating" | "signing" | "sending") => void,
): Promise<TxResult> {
  const kind = contractId === TUSDC_ID ? "token" : "ajo";
  onStep?.("simulating");
  let tx, sim;
  try {
    ({ tx, sim } = await simulate(contractId, method, args));
  } catch (e) {
    throw friendly(e, kind);
  }
  const op = tx.operations[0] as Operation.InvokeHostFunction;
  const entries = sim.result?.auth ?? [];
  const validUntil = sim.latestLedger + 120; // about 10 minutes

  const signed: xdr.SorobanAuthorizationEntry[] = [];
  for (const entry of entries) {
    const info = inspectAuthEntry(entry);
    if (!info.address) {
      throw new FriendlyError("This action needs a signature we cannot ask for.");
    }
    const who = info.address;
    if (!signer || who !== signer.address) {
      throw new FriendlyError(signer ? "This action needs someone else's signature." : "Sign in first.");
    }
    onStep?.("signing");
    try {
      signed.push(await signer.signAuth(entry, validUntil));
    } catch (e) {
      throw friendly(e, kind);
    }
  }

  onStep?.("sending");
  const res = await fetch("/api/relay", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      func: op.func.toXDR("base64"),
      auth: signed.map((e) => e.toXDR("base64")),
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    const m = body?.message || body?.error || `Relay error ${res.status}`;
    throw friendly(body?.origin ? new SimError(m, body.origin) : m, kind);
  }
  return { hash: body.data.hash };
}

export const actions = {
  faucet: (signer: Signer | null, to: string, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(signer, TUSDC_ID, "faucet", [a.addr(to)], onStep),
  create: (
    s: Signer,
    p: { name: string; amount: bigint; periodSecs: number; maxMembers: number; deposit: bigint; earn?: boolean; myName?: string | null },
    onStep?: Parameters<typeof invoke>[4],
  ) =>
    invoke(
      s,
      AJO_ID,
      "create_circle",
      [
        a.addr(s.address),
        a.str(p.name),
        a.addr(BLEND_USDC), // one money for every new circle; earning only adds the Blend pool
        a.i128(p.amount),
        a.u64(p.periodSecs),
        a.u32(p.maxMembers),
        a.i128(p.deposit),
        p.earn ? a.addr(BLEND_POOL) : xdr.ScVal.scvVoid(),
        optStr(p.myName),
      ],
      onStep,
    ),
  join: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4], myName?: string | null) =>
    invoke(s, AJO_ID, "join", [a.u32(id), a.addr(s.address), optStr(myName)], onStep),
  setName: (s: Signer, name: string, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "set_name", [a.addr(s.address), a.str(name.trim().slice(0, 32))], onStep),
  leave: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "leave", [a.u32(id), a.addr(s.address)], onStep),
  start: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4]) => invoke(s, AJO_ID, "start", [a.u32(id)], onStep),
  contribute: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "contribute", [a.u32(id), a.addr(s.address)], onStep),
  contributeFor: (s: Signer, id: number, member: string, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "contribute_for", [a.u32(id), a.addr(s.address), a.addr(member)], onStep),
  requestSwap: (s: Signer, id: number, to: string, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "request_swap", [a.u32(id), a.addr(s.address), a.addr(to)], onStep),
  acceptSwap: (s: Signer, id: number, from: string, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "accept_swap", [a.u32(id), a.addr(s.address), a.addr(from)], onStep),
  cancelSwap: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "cancel_swap", [a.u32(id), a.addr(s.address)], onStep),
  payout: (s: Signer | null, id: number, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "payout", [a.u32(id)], onStep),
  withdraw: (s: Signer, id: number, onStep?: Parameters<typeof invoke>[4]) =>
    invoke(s, AJO_ID, "withdraw_deposit", [a.u32(id), a.addr(s.address)], onStep),
};

/** Find the id of the circle just created, from the transaction's return value. */
export async function createdCircleId(hash: string): Promise<number | null> {
  for (let i = 0; i < 10; i++) {
    const t = await server.getTransaction(hash);
    if (t.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return t.returnValue ? Number(scValToNative(t.returnValue)) : null;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

// ---------- history (contract events) ----------
export type HistoryItem = {
  kind: string;
  hash: string;
  at: string;
  ledger: number;
  member?: string;
  data: Record<string, unknown>;
};

export async function circleHistory(id: number, createdAt?: bigint): Promise<HistoryItem[]> {
  // start at the oldest ledger the RPC still keeps (about 7 days on public testnet)
  const health = (await server.getHealth()) as { oldestLedger?: number; latestLedger?: number };
  const latest = health.latestLedger ?? (await server.getLatestLedger()).sequence;
  const oldest = health.oldestLedger ? health.oldestLedger + 10 : latest - 100_000;
  // ledgers close about every 5s: jump close to the circle's creation instead of scanning a week
  const guess = createdAt ? latest - Math.ceil((Date.now() / 1000 - Number(createdAt)) / 5) - 200 : 0;
  const startLedger = Math.max(oldest, guess, 1);
  const idTopic = a.u32(id).toXDR("base64");
  const items: HistoryItem[] = [];
  let cursor: string | undefined;
  // the RPC scans a limited ledger range per call, so keep paging by cursor
  for (let page = 0; page < 40; page++) {
    const req = {
      filters: [{ type: "contract" as const, contractIds: [AJO_ID], topics: [["*", idTopic, "**"]] }],
      limit: 200,
    };
    const res = cursor
      ? await server.getEvents({ ...req, cursor })
      : await server.getEvents({ ...req, startLedger });
    for (const e of res.events) {
      const topics = e.topic.map((t) => scValToNative(t));
      const raw = scValToNative(e.value);
      items.push({
        kind: String(topics[0]),
        hash: e.txHash,
        at: e.ledgerClosedAt,
        ledger: e.ledger,
        member: topics[2] ? String(topics[2]) : undefined,
        data: raw && typeof raw === "object" ? (raw as Record<string, unknown>) : { value: raw },
      });
    }
    if (!res.cursor || res.cursor === cursor) break;
    cursor = res.cursor;
    const lastLedger = res.events.length ? res.events[res.events.length - 1].ledger : Number(BigInt(res.cursor.split("-")[0]) >> 32n);
    if (res.events.length < 200 && lastLedger >= res.latestLedger - 1) break;
  }
  return items.reverse();
}
