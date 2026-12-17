import { initials, short } from "@/lib/format";

/** Members seated around the pot in payout order. The current recipient glows palm. */
export function PotRing({
  members,
  current,
  received,
  me,
  centre,
  sub,
}: {
  members: string[];
  current: number | null;
  received: boolean[];
  me?: string | null;
  centre: string;
  sub: string;
}) {
  const n = Math.max(members.length, 1);
  const R = 118;
  return (
    <figure className="relative mx-auto aspect-square w-full max-w-[320px]">
      <svg viewBox="-160 -160 320 320" className="absolute inset-0 size-full" aria-hidden>
        <circle r={R} fill="none" stroke="var(--color-line)" strokeWidth="2" strokeDasharray="6 6" />
        {current !== null && members.length > 0 && (
          <path
            d={arc(R, -90, -90 + (360 * (current + 1)) / n)}
            fill="none"
            stroke="var(--color-palm)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
      </svg>
      {members.map((m, i) => {
        const ang = ((-90 + (360 * i) / n) * Math.PI) / 180;
        const x = 50 + (Math.cos(ang) * R * 100) / 320;
        const y = 50 + (Math.sin(ang) * R * 100) / 320;
        const isNow = current === i;
        const done = received[i];
        return (
          <div
            key={m}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-center"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <div
              className={`grid size-11 place-items-center rounded-full border-2 font-mono text-xs font-medium ${
                isNow
                  ? "pulse-palm border-palm bg-palm text-card"
                  : done
                    ? "border-leaf bg-card text-leaf"
                    : "border-ink/70 bg-card text-ink"
              }`}
              title={m}
            >
              {i + 1}
            </div>
            <div className="mt-1 whitespace-nowrap font-mono text-[11px] text-ink-soft">
              {me === m ? "you" : initials(m) + " " + short(m, 2).slice(-2)}
            </div>
          </div>
        );
      })}
      <figcaption className="absolute inset-[26%] grid place-content-center rounded-full text-center">
        <span className="font-display text-[28px] leading-8 sm:text-h3">{centre}</span>
        <span className="mt-1 text-cap text-ink-soft">{sub}</span>
      </figcaption>
    </figure>
  );
}

function arc(r: number, a0: number, a1: number) {
  if (a1 - a0 >= 359.9) a1 = a0 + 359.9;
  const p = (a: number) => [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}
