"use client";
import { useCallback, useState } from "react";
import { FriendlyError } from "@/lib/ajo";
import { Notice, Spinner, TxLink } from "./ui";

type Phase = "idle" | "simulating" | "signing" | "sending" | "done" | "error";
const WORDS: Record<Phase, string> = {
  idle: "",
  simulating: "Checking with the network",
  signing: "Confirm with your passkey",
  sending: "Sending (fees paid by AjoCircle)",
  done: "Done",
  error: "",
};

export function useTx() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [label, setLabel] = useState("");
  const [hash, setHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <T extends { hash: string }>(what: string, fn: (onStep: (s: "simulating" | "signing" | "sending") => void) => Promise<T>) => {
    setLabel(what);
    setError(null);
    setHash(null);
    setPhase("simulating");
    try {
      const r = await fn((s) => setPhase(s));
      setHash(r.hash);
      setPhase("done");
      return r;
    } catch (e) {
      setError(e instanceof FriendlyError || e instanceof Error ? e.message : String(e));
      setPhase("error");
      return null;
    }
  }, []);

  const busy = phase === "simulating" || phase === "signing" || phase === "sending";

  const view =
    phase === "idle" ? null : (
      <div className="mt-4" aria-live="polite">
        {busy && (
          <Notice>
            <span className="inline-flex items-center gap-2"><Spinner /> {label}: {WORDS[phase]}…</span>
          </Notice>
        )}
        {phase === "done" && hash && (
          <Notice tone="ok">
            {label}: done. Receipt <TxLink hash={hash} />
          </Notice>
        )}
        {phase === "error" && <Notice tone="error">{error}</Notice>}
      </div>
    );

  return { run, busy, phase, view, reset: () => setPhase("idle") };
}
