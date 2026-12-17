"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Notice, inputCls } from "@/components/ui";

export default function JoinPage() {
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function go(e: React.FormEvent) {
    e.preventDefault();
    const m = v.match(/\/c\/(\d+)/) || v.trim().match(/^#?(\d+)$/);
    if (!m) return setErr("Paste the link you were sent, or type the circle number.");
    router.push(`/c/${m[1]}`);
  }

  return (
    <div className="mx-auto max-w-[640px] px-5 py-12 md:py-20">
      <p className="font-mono text-cap uppercase tracking-[0.18em] text-palm">Join</p>
      <h1 className="mt-2 font-display text-h2 md:text-h1">Got an invite?</h1>
      <p className="mt-3 text-ink-soft">Open the link your friend sent. If it opened somewhere else, paste it here.</p>
      <form onSubmit={go} className="mt-8 grid gap-4">
        <Field label="Invite link or circle number" htmlFor="link">
          <input id="link" className={inputCls} placeholder="https://…/c/12 or 12" value={v} onChange={(e) => { setV(e.target.value); setErr(null); }} />
        </Field>
        {err && <Notice tone="error">{err}</Notice>}
        <Button type="submit" className="justify-self-start">Open the circle</Button>
      </form>
    </div>
  );
}
