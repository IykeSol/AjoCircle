"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { actions, ajo, circleHistory, getUsdc, interestSoFar, nameOf, PayState, Status, unitOf, type Circle, type HistoryItem, type Member, type Passport, type Round, type SwapRequest } from "@/lib/ajo";
import { countdown, money, naira, periodLabel, short } from "@/lib/format";
import { localName, useWallet } from "@/lib/wallet";
import { useSignIn } from "@/components/SignIn";
import { useTx } from "@/components/useTx";
import { PotRing } from "@/components/PotRing";
import { STATUS_CLS, STATUS_WORD } from "@/components/RecentCircles";
import { Nudge, reminderText } from "@/components/Nudge";
import { BLEND_USDC, EXPLORER } from "@/lib/config";
import { AddrLink, Button, Card, Notice, Skeleton, Stamp, TxLink, inputCls } from "@/components/ui";
import { TrustChip } from "@/components/Passport";

type Data = { circle: Circle; members: Member[]; rounds: Round[]; passports: Record<string, Passport>; swaps: SwapRequest[] };

export default function CirclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idStr } = use(params);
  const id = Number(idStr);
  const isNew = useSearchParams().get("new") === "1";
  const w = useWallet();
  const { ensureSigner } = useSignIn();
  const tx = useTx();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [hist, setHist] = useState<HistoryItem[] | null>(null);
  const [bal, setBal] = useState<bigint | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [blend, setBlend] = useState<{ bRate: bigint; apr: number } | null>(null);
  const createdRef = useRef<bigint | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const [circle, members] = await Promise.all([ajo.getCircle(id), ajo.getMembers(id)]);
      const lastRound = circle.status === Status.Open ? -1 : Math.min(circle.round, circle.members.length - 1);
      const [rounds, pps, swaps] = await Promise.all([
        Promise.all(Array.from({ length: lastRound + 1 }, (_, i) => ajo.getRound(id, i))),
        Promise.all(circle.members.map((m) => ajo.passport(m).catch(() => null))),
        ajo.swaps(id).catch(() => [] as SwapRequest[]),
      ]);
      const passports: Record<string, Passport> = {};
      pps.forEach((p, i) => p && (passports[circle.members[i]] = p));
      createdRef.current = circle.created_at;
      setData({ circle, members, rounds, passports, swaps });
      setErr(null);
    } catch (e) {
      const m = String((e as Error)?.message || e);
      setErr(/#4\)|CircleNotFound|MissingValue/.test(m) ? "notfound" : m);
    }
    circleHistory(id, createdRef.current).then(setHist).catch((e) => { console.error("history", e); setHist((h) => h ?? []); });
  }, [id]);

  useEffect(() => {
    if (!Number.isFinite(id) || id < 1) return setErr("notfound");
    load();
    const t = setInterval(load, 12000);
    return () => clearInterval(t);
  }, [id, load]);

  useEffect(() => {
    if (data?.circle.yield_pool && !blend) ajo.blendReserve().then(setBlend).catch(() => {});
  }, [data, blend]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!w.address) return setBal(null);
    if (!data) return;
    ajo.balanceOf(data.circle.token, w.address).then(setBal).catch(() => {});
  }, [w.address, data]);

  async function act(label: string, fn: (s: Awaited<ReturnType<typeof ensureSigner>>, onStep: Parameters<typeof actions.join>[2]) => Promise<{ hash: string }>) {
    let s;
    try {
      s = await ensureSigner();
    } catch {
      return;
    }
    const r = await tx.run(label, (onStep) => fn(s, onStep));
    if (r) {
      window.dispatchEvent(new Event("ajo:refresh"));
      await load();
    }
  }

  if (err === "notfound")
    return (
      <Empty title={`There is no circle #${idStr}.`} body="Check the link with whoever sent it. Circle numbers are counted from 1." />
    );
  if (err && !data) return <Empty title="We could not reach the network." body={err} />;
  if (!data) return <Loading />;

  const { circle: c, members, rounds, passports, swaps } = data;
  const U = unitOf(c);
  const me = w.address;
  const myIndex = me ? c.members.indexOf(me) : -1;
  const meMember = myIndex >= 0 ? members[myIndex] : null;
  const isCreator = me === c.creator;
  const cur = c.status === Status.Active ? rounds[c.round] : null;
  const deadlineMs = cur ? Number(cur.deadline) * 1000 : 0;
  const msLeft = deadlineMs - now;
  const allPaid = cur ? cur.states.every((s) => s === PayState.Paid) : false;
  const canPayout = !!cur && (allPaid || msLeft <= 0);
  const myState = cur && myIndex >= 0 ? cur.states[myIndex] : null;
  const pot = c.amount * BigInt(c.status === Status.Open ? c.max_members : c.members.length || 1);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/c/${c.id}` : `/c/${c.id}`;
  const outgoing = me ? swaps.find((x) => x.from === me) : undefined;
  const incoming = me ? swaps.filter((x) => x.to === me) : [];
  const canSwap = myIndex >= 0 && (c.status === Status.Open || (c.status === Status.Active && myIndex > c.round));
  const swapTargets = c.members
    .map((m, i) => ({ m, i }))
    .filter(({ m, i }) => m !== me && (c.status === Status.Open || (c.status === Status.Active && i > c.round)))
    .map((t) => ({ ...t, n: nameOf(t.m, passports) }));
  const unpaidOthers = cur ? c.members.map((m, i) => ({ m, i })).filter(({ m, i }) => m !== me && cur.states[i] === PayState.Unpaid) : [];
  const seatOf = (addr: string) => c.members.indexOf(addr) + 1;
  const nm = (addr: string) => nameOf(addr, passports, me);
  const tagOf = (addr: string, seat: number) => {
    const n = passports[addr]?.name?.trim();
    if (!n) return String(seat);
    const parts = n.split(/\s+/);
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : n.slice(0, 2)).toUpperCase();
  };

  // the one thing this person should do next, pinned to the bottom on phones
  type Primary = { label: string; tone: "primary" | "palm" | "secondary"; run: () => void } | null;
  let primary: Primary = null;
  if (!me) primary = { label: "Sign in to take part", tone: "primary", run: () => ensureSigner().catch(() => {}) };
  else if (c.status === Status.Open && myIndex < 0 && c.members.length < c.max_members)
    primary = { label: `Join · ${money(c.deposit, U)} deposit`, tone: "primary", run: () => act("Joining", (s, o) => actions.join(s, id, o, localName(s.address))) };
  else if (c.status === Status.Open && isCreator && c.members.length >= 2)
    primary = { label: `Start with ${c.members.length} people`, tone: "primary", run: () => act("Starting the circle", (s, o) => actions.start(s, id, o)) };
  else if (myState === PayState.Unpaid)
    primary = { label: `Pay ${money(c.amount, U)}`, tone: "palm", run: () => act("Paying in", (s, o) => actions.contribute(s, id, o)) };
  else if (canPayout && cur)
    primary = { label: `Release the pot to ${cur.recipient === me ? "me" : `seat ${c.round + 1}`}`, tone: "secondary", run: () => act("Releasing the pot", (s, o) => actions.payout(s, id, o)) };
  else if (c.status === Status.Completed && meMember && meMember.deposit_left > 0n)
    primary = { label: `Take back ${money(meMember.deposit_left, U)}`, tone: "primary", run: () => act("Taking back your deposit", (s, o) => actions.withdraw(s, id, o)) };

  const needsFunds = bal !== null && ((c.status === Status.Open && myIndex < 0 && bal < c.deposit) || (myState === PayState.Unpaid && bal < c.amount));

  return (
    <div className={`mx-auto max-w-[1120px] px-5 py-8 md:py-12 ${primary ? "pb-28 lg:pb-12" : ""}`}>
      {/* title */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-cap text-ink-soft">Circle #{c.id}</p>
          <h1 className="mt-1 font-display text-h2 md:text-h1">{c.name || `Circle #${c.id}`}</h1>
          <p className="mt-2 text-ink-soft">
            <span className="font-mono text-ink">{money(c.amount, U)}</span> {periodLabel(Number(c.period_secs))} · {c.status === Status.Open ? `up to ${c.max_members}` : c.members.length} people · deposit {money(c.deposit, U)}
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 font-mono text-cap ${STATUS_CLS[c.status]}`}>{STATUS_WORD[c.status]}</span>
      </div>

      {isNew && c.status === Status.Open && (
        <div className="mt-6"><Notice tone="ok">Your circle is live. Send the invite link below to the people you trust.</Notice></div>
      )}

      {c.yield_pool && (
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border-[1.5px] border-leaf/40 bg-leaf/5 px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-2 font-medium text-leaf">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 17l5-5 4 4 7-8" strokeLinecap="round" strokeLinejoin="round" /><path d="M15 8h5v5" strokeLinecap="round" /></svg>
            Earning on Blend{blend ? ` · about ${(blend.apr * 100).toFixed(1)}% a year` : ""}
          </span>
          {c.status === Status.Completed ? (
            <span>Interest earned <strong className="font-mono">{money(c.yield_earned, U)}</strong>, split equally and added to everyone&apos;s deposit.</span>
          ) : (
            <span>
              In the pool now <span className="font-mono">{money(c.yield_principal, U)}</span> · interest so far{" "}
              <strong className="font-mono">{blend ? money(interestSoFar(c, blend.bRate), U) : "…"}</strong>
            </span>
          )}
          <a className="ml-auto text-indigo underline decoration-dashed underline-offset-4" href={`${EXPLORER}/contract/${c.yield_pool}`} target="_blank" rel="noreferrer">Blend pool</a>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* left column */}
        <div className="grid min-w-0 grid-cols-1 gap-8">
          <Card className="grid grid-cols-1 gap-6 p-5 sm:p-6 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-center">
            <PotRing
              labels={c.members.map((a) => nameOf(a, passports, me))}
              members={c.members}
              current={c.status === Status.Active ? c.round : null}
              received={members.map((m, i) => m.received && !rounds[i]?.forfeited)}
              me={me}
              centre={money(c.status === Status.Active && cur ? (cur.pot > 0n ? cur.pot : pot) : pot, U).replace(` ${U}`, "")}
              sub={c.status === Status.Active && cur ? `${U} in round ${c.round + 1}` : `${U} pot each round`}
            />
            <div>
              {c.status === Status.Open && (
                <>
                  <p className="font-display text-h3">{c.members.length} of {c.max_members} have joined</p>
                  <p className="mt-2 text-ink-soft">The order around the circle is the payout order. It is fixed when the creator starts the circle.</p>
                </>
              )}
              {c.status === Status.Active && cur && (
                <>
                  <p className="text-sm text-ink-soft">Round {c.round + 1} of {c.members.length}. Collecting now:</p>
                  <p className="mt-1 font-display text-h3">{nm(cur.recipient)}</p>
                  <p className="text-cap text-ink-soft">Seat {c.round + 1}</p>
                  {cur.recipient !== me && <p className="font-mono text-cap text-ink-soft">{short(cur.recipient, 6)}</p>}
                  {cur.states[c.round] === PayState.Unpaid && (
                    <p className="mt-2 rounded-ctl border-l-[3px] border-ochre bg-ochre/5 px-3 py-2 text-sm">
                      {cur.recipient === me ? "You have" : `${nm(cur.recipient)} has`} not paid this round yet. If the round ends unpaid, {cur.recipient === me ? "you lose" : "they lose"} this pot and {cur.recipient === me ? "your" : "their"} deposit: everyone who paid gets their money back plus a share of that deposit.
                    </p>
                  )}
                  {(() => {
                    const owes = members[c.round]?.debt ?? 0n;
                    return owes > 0n ? (
                      <p className="mt-2 rounded-ctl border-l-[3px] border-clay bg-clay/5 px-3 py-2 text-sm">
                        {cur.recipient === me ? "You owe" : "This seat owes"} {money(owes, U)} from rounds they missed. It comes out of this pot and goes back to the people who were shorted.
                      </p>
                    ) : null;
                  })()}
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Stat k="Paid so far" v={`${cur.states.filter((s) => s !== PayState.Unpaid).length} / ${c.members.length}`} />
                    <Stat k={msLeft > 0 ? "Round ends in" : "Round ended"} v={msLeft > 0 ? countdown(msLeft) : "now"} accent={msLeft > 0 && msLeft < 3600_000} />
                  </div>
                  <p className="mt-3 text-cap text-ink-soft">{naira(pot)} per pot (estimate)</p>
                </>
              )}
              {c.status === Status.Completed && (
                <>
                  <p className="font-display text-h3">All {c.members.length} rounds paid out.</p>
                  <p className="mt-2 text-ink-soft">
                    {money(c.total_paid_out, U)} moved through this circle.
                    {c.total_shortfall > 0n
                      ? ` ${money(c.total_shortfall, U)} was short because of missed payments; ${money(c.total_recovered, U)} of it was repaid out of the defaulters' own pots.`
                      : " Nobody was short."}
                    {rounds.filter((x) => x.forfeited).length > 0 &&
                      ` ${rounds.filter((x) => x.forfeited).length} turn${rounds.filter((x) => x.forfeited).length > 1 ? "s were" : " was"} lost by someone who did not pay on their own turn; the others were refunded.`}
                  </p>
                </>
              )}
            </div>
          </Card>

          {/* the esusu card */}
          <section aria-labelledby="card-h">
            <h2 id="card-h" className="font-display text-h3">The card</h2>
            <p className="mt-1 text-sm text-ink-soft">One row per person, one column per round. Stamps are written by the contract, not by a collector.</p>
            <Card className="mt-4 overflow-x-auto p-4 sm:p-5">
              {c.members.length === 0 ? (
                <p className="text-ink-soft">Nobody yet.</p>
              ) : (
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="font-mono text-[11px] text-ink-soft">
                      <th className="pb-2 text-left font-normal">Seat</th>
                      {c.members.map((_, i) => (
                        <th key={i} className={`pb-2 font-normal ${c.status === Status.Active && i === c.round ? "text-palm" : ""}`}>R{i + 1}</th>
                      ))}
                      <th className="hidden pb-2 text-right font-normal sm:table-cell">Deposit left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m, r) => (
                      <tr key={m.address} className={`border-t-[1.5px] border-dashed border-line ${m.address === me ? "bg-palm/5" : ""}`}>
                        <td className="py-2.5 pr-2 text-sm">
                          <span className="font-mono text-ink-soft">{r + 1}.</span> <span className="font-medium">{nm(m.address)}</span>
                          <span className="block"><AddrLink addr={m.address} /></span>
                          {m.address === c.creator && <span className="ml-1 text-cap text-ink-soft">(creator)</span>}
                          <span className="mt-1 block"><TrustChip p={passports[m.address]} /></span>
                          {m.debt > 0n && <span className="mt-1 block font-mono text-[11px] text-clay">owes {money(m.debt, U)}</span>}
                          {m.credit > 0n && <span className="mt-1 block font-mono text-[11px] text-ochre">is owed {money(m.credit, U)}</span>}
                        </td>
                        {c.members.map((_, col) => {
                          const st = rounds[col]?.states[r] ?? PayState.Unpaid;
                          const isRecipientCell = col === r;
                          return (
                            <td key={col} className="py-2 text-center">
                              <span className={`inline-grid rounded-full ${isRecipientCell ? "outline-2 outline-offset-2 outline-dashed outline-palm/40" : ""}`} title={isRecipientCell ? "Collects this round" : undefined}>
                                <Stamp state={st} tag={tagOf(m.address, r + 1)} seed={r * 7 + col} size={c.members.length > 5 ? 28 : 32} />
                              </span>
                            </td>
                          );
                        })}
                        <td className="hidden py-2 text-right font-mono text-sm sm:table-cell">
                          {money(m.deposit_left, U).replace(` ${U}`, "")}
                          {m.missed > 0 && <span className="block text-[11px] text-clay">missed {m.missed}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t-[1.5px] border-dashed border-line pt-3 text-cap text-ink-soft">
                <Legend cls="border-leaf" t="paid" />
                <Legend cls="border-ochre" t="covered by deposit" />
                <Legend cls="border-clay" t="missed, paid short" />
                <Legend cls="border-dashed border-clay" t="skipped own turn, lost the pot" />
                <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full outline-2 outline-dashed outline-palm/40" /> collects that round</span>
              </p>
            </Card>
          </section>

          {/* history */}
          <section aria-labelledby="hist-h">
            <h2 id="hist-h" className="font-display text-h3">Receipts</h2>
            <p className="mt-1 text-sm text-ink-soft">Every action, with a link to the public explorer. Testnet keeps about a week of these.</p>
            <div className="mt-4 border-t-[1.5px] border-dashed border-line">
              {hist === null ? (
                <div className="grid gap-2 py-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
              ) : hist.length === 0 ? (
                <p className="py-4 text-ink-soft">No receipts in the last week.</p>
              ) : (
                hist.map((h, i) => <HistRow key={h.hash + i} h={h} me={me} unit={U} names={passports} />)
              )}
            </div>
          </section>
        </div>

        {/* right column: actions */}
        <aside className="grid min-w-0 grid-cols-1 content-start gap-4 lg:sticky lg:top-6">
          <Card className="p-5">
            <h2 className="font-display text-lead">What you can do</h2>
            <div className="mt-4 grid gap-3">
              {!me && (
                <>
                  <p className="text-sm text-ink-soft">Sign in with a passkey to join or pay. It takes a few seconds.</p>
                  <Button onClick={() => ensureSigner().catch(() => {})}>Sign in</Button>
                </>
              )}

              {me && c.status === Status.Open && myIndex < 0 && (
                c.members.length >= c.max_members ? (
                  <Notice tone="warn">This circle is full.</Notice>
                ) : (
                  <>
                    <p className="text-sm">
                      Joining puts down a <strong>{money(c.deposit, U)}</strong> deposit. You will be seat {c.members.length + 1} and collect in round {c.members.length + 1}.
                    </p>
                    <Button onClick={() => act("Joining", (s, o) => actions.join(s, id, o, localName(s.address)))} loading={tx.busy}>Join this circle</Button>
                  </>
                )
              )}

              {me && c.status === Status.Open && myIndex >= 0 && (
                <>
                  <p className="text-sm">You are seat <strong>{myIndex + 1}</strong>. {c.members.length < c.max_members ? `Waiting for ${c.max_members - c.members.length} more.` : "The circle is full."}</p>
                  {isCreator ? (
                    <Button onClick={() => act("Starting the circle", (s, o) => actions.start(s, id, o))} loading={tx.busy} disabled={c.members.length < 2}>
                      Start now with {c.members.length} {c.members.length === 1 ? "person" : "people"}
                    </Button>
                  ) : (
                    <Button tone="quiet" className="justify-self-start" onClick={() => act("Leaving", (s, o) => actions.leave(s, id, o))}>Leave and take my deposit back</Button>
                  )}
                  {isCreator && c.members.length < 2 && <p className="text-cap text-ink-soft">You need at least one more person to start.</p>}
                </>
              )}

              {me && c.status === Status.Active && myIndex >= 0 && myState === PayState.Unpaid && (
                <>
                  <p className="text-sm">Your payment for round {c.round + 1} is due{msLeft > 0 ? ` in ${countdown(msLeft)}` : " now"}.</p>
                  <Button tone="palm" onClick={() => act("Paying in", (s, o) => actions.contribute(s, id, o))} loading={tx.busy}>Pay {money(c.amount, U)}</Button>
                </>
              )}
              {me && c.status === Status.Active && myIndex >= 0 && myState !== null && myState !== PayState.Unpaid && (
                <div className="flex items-center gap-3">
                  <Stamp state={myState} tag="" size={40} animate />
                  <p className="text-sm">You have paid for round {c.round + 1}. Nothing to do until the next round.</p>
                </div>
              )}

              {c.status === Status.Active && cur && (
                <div className="border-t-[1.5px] border-dashed border-line pt-3">
                  {canPayout ? (
                    <>
                      <p className="text-sm">{allPaid ? "Everyone has paid." : "The round is over. Missing payments come from deposits."} Anyone can release the pot.</p>
                      <Button className="mt-2 w-full" tone="secondary" onClick={() => act("Releasing the pot", (s, o) => actions.payout(s, id, o))} loading={tx.busy}>
                        Pay the pot to {cur.recipient === me ? "me" : `seat ${c.round + 1}`}
                      </Button>
                    </>
                  ) : (
                    <p className="text-sm text-ink-soft">The pot is released when everyone has paid or the round ends.</p>
                  )}
                </div>
              )}

              {me && c.status === Status.Completed && meMember && (
                meMember.deposit_left > 0n ? (
                  <Button onClick={() => act("Taking back your deposit", (s, o) => actions.withdraw(s, id, o))} loading={tx.busy}>Take back {money(meMember.deposit_left, U)}</Button>
                ) : (
                  <p className="text-sm text-ink-soft">Your deposit has been settled. Thanks for saving together.</p>
                )
              )}

              {tx.view}
            </div>
          </Card>

          {cur && myIndex >= 0 && cur.states.some((x) => x === PayState.Unpaid) && (
            <Card className="p-5">
              <h2 className="mb-2 font-display text-lead">Remind people</h2>
              <Nudge
                text={reminderText({
                  name: c.name,
                  round: c.round + 1,
                  msLeft,
                  amount: money(c.amount, U),
                  who: c.members.filter((_, i) => cur.states[i] === PayState.Unpaid).map((a) => nameOf(a, passports)),
                  url: shareUrl,
                })}
              />
            </Card>
          )}

          {cur && me && unpaidOthers.length > 0 && (
            <Card className="p-5">
              <h2 className="font-display text-lead">Pay for someone</h2>
              <p className="mt-1 text-sm text-ink-soft">Covering a friend this round? It counts as on time for them, and your passport records the help.</p>
              <ul className="mt-3 grid gap-2">
                {unpaidOthers.map(({ m, i }) => (
                  <li key={m} className="flex items-center justify-between gap-3 border-t-[1.5px] border-dashed border-line pt-2">
                    <span className="text-sm">{nm(m)} <span className="text-ink-soft">· seat {i + 1}</span></span>
                    <Button tone="quiet" onClick={() => act(`Paying for seat ${i + 1}`, (s, o) => actions.contributeFor(s, id, m, o))}>Cover {money(c.amount, U)}</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {myIndex >= 0 && c.status !== Status.Completed && (incoming.length > 0 || !!outgoing || (canSwap && swapTargets.length > 0) || (c.status === Status.Active && myIndex <= c.round)) && (
            <Card className="p-5">
              <h2 className="font-display text-lead">Swap your turn</h2>
              {incoming.map((x) => (
                <div key={x.from} className="mt-3 rounded-ctl border-l-[3px] border-palm bg-paper p-3 text-sm">
                  <p>{nm(x.from)} (seat {seatOf(x.from)}) wants to swap with you. You would collect in round {seatOf(x.from)} instead of round {myIndex + 1}.</p>
                  <div className="mt-2 flex gap-4">
                    <Button tone="quiet" onClick={() => act("Swapping turns", (s, o) => actions.acceptSwap(s, id, x.from, o))}>Accept swap</Button>
                    <Button tone="quiet" className="text-clay" onClick={() => act("Declining", (s, o) => actions.cancelSwap(s, id, o))}>Decline</Button>
                  </div>
                </div>
              ))}
              {outgoing ? (
                <div className="mt-3 text-sm">
                  <p>You asked {nm(outgoing.to)} (seat {seatOf(outgoing.to)}) to swap. Waiting for them to accept.</p>
                  <Button tone="quiet" className="mt-1" onClick={() => act("Cancelling request", (s, o) => actions.cancelSwap(s, id, o))}>Cancel request</Button>
                </div>
              ) : canSwap && swapTargets.length > 0 ? (
                <SwapAsk targets={swapTargets} onAsk={(to) => act("Asking to swap", (s, o) => actions.requestSwap(s, id, to, o))} busy={tx.busy} />
              ) : !incoming.length ? (
                <p className="mt-1 text-sm text-ink-soft">Your turn has come, so it can no longer be swapped.</p>
              ) : null}
            </Card>
          )}

          {cur && myIndex >= 0 && msLeft > 0 && (
            <Card className="p-5">
              <p className="text-sm">Round {c.round + 1} closes {new Date(deadlineMs).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</p>
              <Button tone="quiet" className="mt-1" onClick={() => downloadIcs(c, cur, shareUrl)}>Add a reminder to my calendar</Button>
            </Card>
          )}

          {me && (
            <Card className="p-5">
              <p className="flex items-baseline justify-between text-sm">
                <span className="text-ink-soft">Your test balance</span>
                <span className="font-mono">{bal === null ? "…" : money(bal, U)}</span>
              </p>
              {needsFunds && <p className="mt-2 text-sm text-clay">Not enough {U} for this. Grab some free test money.</p>}
              {c.token === BLEND_USDC ? (
                <Button tone="quiet" className="mt-2" onClick={() => act("Getting 100 test USDC", (s) => getUsdc(s.address))}>Get test USDC</Button>
              ) : (
                <Button tone="quiet" className="mt-2" onClick={() => act("Getting 500 test tUSDC", (s, o) => actions.faucet(s, s.address, o))}>Get test tUSDC</Button>
              )}
            </Card>
          )}

          {c.status === Status.Open && (
            <Card className="p-5">
              <h2 className="font-display text-lead">Invite people</h2>
              <p className="mt-1 text-sm text-ink-soft">Anyone with this link can join until the circle is full or started.</p>
              <ShareBox url={shareUrl} name={c.name} amount={money(c.amount, U)} period={periodLabel(Number(c.period_secs))} />
            </Card>
          )}
        </aside>
      </div>

      {primary && (
        <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:bottom-0 lg:hidden">
          {tx.phase !== "idle" && <div className="-mt-3 mb-2">{tx.view}</div>}
          <Button tone={primary.tone} className="w-full" loading={tx.busy} onClick={primary.run}>{primary.label}</Button>
        </div>
      )}
    </div>
  );
}

function SwapAsk({ targets, onAsk, busy }: { targets: { m: string; i: number; n: string }[]; onAsk: (to: string) => void; busy: boolean }) {
  const [to, setTo] = useState(targets[0]?.m ?? "");
  return (
    <div className="mt-2 grid gap-2">
      <p className="text-sm text-ink-soft">Need the money sooner, or later? Ask someone to trade seats. It only happens if they accept.</p>
      <label htmlFor="swap-to" className="sr-only">Seat to swap with</label>
      <select id="swap-to" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
        {targets.map(({ m, i, n }) => (
          <option key={m} value={m}>{n} · seat {i + 1}, collects in round {i + 1}</option>
        ))}
      </select>
      <Button tone="secondary" onClick={() => onAsk(to)} loading={busy} disabled={!to}>Ask to swap</Button>
    </div>
  );
}

function downloadIcs(c: Circle, r: Round, url: string) {
  const end = new Date(Number(r.deadline) * 1000);
  const start = new Date(end.getTime() - 15 * 60 * 1000);
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Turnpot//EN",
    "BEGIN:VEVENT",
    `UID:turnpot-${c.id}-${r.index}@turnpot`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`,
    `DTEND:${f(end)}`,
    `SUMMARY:Turnpot: pay ${money(c.amount, unitOf(c))} for ${c.name}`,
    `DESCRIPTION:Round ${r.index + 1} closes now. Pay here: ${url}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Turnpot payment due soon",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `turnpot-round-${r.index + 1}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Stat({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="rounded-ctl border border-line bg-paper px-3 py-2">
      <p className="text-cap text-ink-soft">{k}</p>
      <p className={`font-mono text-lead ${accent ? "text-palm" : ""}`}>{v}</p>
    </div>
  );
}

function Legend({ cls, t }: { cls: string; t: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className={`size-3 rounded-full border-2 ${cls}`} /> {t}</span>;
}

const KIND_WORDS: Record<string, string> = {
  created: "Circle created",
  joined: "Joined",
  left: "Left",
  started: "Circle started",
  paid: "Paid in",
  missed: "Missed, deposit used",
  payout: "Pot paid out",
  completed: "Circle finished",
  withdrew: "Deposit returned",
  paidfor: "Paid by a friend",
  yield: "Interest shared",
  repaid: "Repaid from their pot",
  forfeit: "Lost their turn and deposit (did not pay)",
  refund: "Money returned",
  swapask: "Asked to swap turns",
  swapped: "Turns swapped",
};

function HistRow({ h, me, unit, names }: { h: HistoryItem; me: string | null; unit: string; names: Record<string, Passport> }) {
  const who = h.member || (h.data.recipient as string) || (h.data.creator as string);
  const amt = (h.data.pot ?? h.data.amount ?? h.data.deposit ?? h.data.covered ?? h.data.total ?? h.data.refunded) as bigint | undefined;
  const to = h.kind === "repaid" ? (h.data.to as string | undefined) : undefined;
  const round = h.data.round as number | undefined;
  return (
    <div className="ledger-rule grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3 sm:grid-cols-[140px_1fr_auto_auto]">
      <span className="hidden font-mono text-cap text-ink-soft sm:block">{new Date(h.at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      <span className="text-sm">
        <span className={`font-medium ${h.kind === "missed" ? "text-ochre" : h.kind === "payout" ? "text-leaf" : ""}`}>
          {h.kind === "missed" && (h.data.covered === undefined || BigInt(h.data.covered as bigint) === 0n) ? "Missed" : KIND_WORDS[h.kind] ?? h.kind}
        </span>
        {round !== undefined && <span className="text-ink-soft"> · round {Number(round) + 1}</span>}
        {who && <span className="text-ink-soft"> · {who === me ? "you" : nameOf(String(who), names)}</span>}
        {to && <span className="text-ink-soft"> to {to === me ? "you" : nameOf(to, names)}</span>}
      </span>
      <span className="text-right font-mono text-sm">{amt !== undefined && BigInt(amt) > 0n ? money(amt, unit) : ""}</span>
      <span className="col-span-2 sm:col-span-1"><TxLink hash={h.hash} /></span>
    </div>
  );
}

function ShareBox({ url, name, amount, period }: { url: string; name: string; amount: string; period: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Join my Ajo "${name}" on Turnpot: ${amount} ${period}. ${url}`;
  return (
    <div className="mt-3 grid grid-cols-1 gap-2">
      <div className="flex min-w-0 items-center gap-2 rounded-ctl border-[1.5px] border-dashed border-line bg-paper px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-sm">{url.replace(/^https?:\/\//, "")}</span>
        <button
          className="shrink-0 rounded-ctl bg-indigo px-3 py-1.5 text-sm text-card hover:bg-indigo-deep"
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <a className="text-sm text-indigo underline underline-offset-4" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
    </div>
  );
}

function Loading() {
  return (
    <div className="mx-auto grid max-w-[1120px] gap-6 px-5 py-12">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-5 w-1/2" />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Skeleton className="h-80" />
        <Skeleton className="h-60" />
      </div>
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-[640px] px-5 py-20">
      <h1 className="font-display text-h2">{title}</h1>
      <p className="mt-3 break-words text-ink-soft">{body}</p>
      <a href="/" className="mt-6 inline-block text-indigo underline underline-offset-4">Back to the start</a>
    </div>
  );
}
