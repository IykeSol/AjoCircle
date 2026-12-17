"use client";
// One place that knows who the user is and how to get their signature.
// Passkey smart accounts first (no seed phrase, no XLM). Freighter as fallback.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authorizeEntry, xdr } from "@stellar/stellar-sdk";
import type { SmartAccountKit } from "smart-account-kit";
import {
  ACCEPTED_WASM_HASHES,
  ACCOUNT_WASM_HASH,
  NETWORK_PASSPHRASE,
  RPC_URL,
  WEBAUTHN_VERIFIER,
} from "./config";
import type { Signer } from "./ajo";

type Kind = "passkey" | "freighter";
type WalletState = {
  ready: boolean;
  signer: Signer | null;
  address: string | null;
  kind: Kind | null;
  busy: string | null;
  error: string | null;
  createPasskey: (name: string) => Promise<string>;
  signInPasskey: () => Promise<string>;
  connectFreighter: () => Promise<string>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

const Ctx = createContext<WalletState | null>(null);
const KIND_KEY = "ajo.wallet.kind";
const NAME_KEY = (addr: string) => `turnpot.name.${addr}`;

/** The name this device's user typed at sign-up (saved on-chain on their first create or join). */
export function localName(addr: string | null | undefined): string | null {
  if (!addr || typeof window === "undefined") return null;
  return localStorage.getItem(NAME_KEY(addr));
}
export function rememberName(addr: string, name: string) {
  if (name.trim()) localStorage.setItem(NAME_KEY(addr), name.trim().slice(0, 32));
}

let kitPromise: Promise<SmartAccountKit> | null = null;
function getKit() {
  if (!kitPromise) {
    kitPromise = import("smart-account-kit").then(
      ({ SmartAccountKit, IndexedDBStorage }) =>
        new SmartAccountKit({
          rpcUrl: RPC_URL,
          networkPassphrase: NETWORK_PASSPHRASE,
          accountWasmHash: ACCOUNT_WASM_HASH,
          acceptedWasmHashes: ACCEPTED_WASM_HASHES,
          webauthnVerifierAddress: WEBAUTHN_VERIFIER,
          relayerUrl: `${window.location.origin}/api/relay`,
          storage: new IndexedDBStorage(),
          rpName: "Turnpot",
          sessionExpiryMs: 30 * 24 * 60 * 60 * 1000,
        }),
    );
  }
  return kitPromise;
}

function passkeySigner(kit: SmartAccountKit, address: string): Signer {
  return {
    kind: "passkey",
    address,
    signAuth: async (entry) => {
      // same resolver the kit's own sign() uses: which context rule applies to each call
      const resolver = (kit as unknown as {
        resolveConnectedContextRuleIds: (e: xdr.SorobanAuthorizationEntry, c: undefined, cache: Map<unknown, unknown>) => Promise<number[]>;
      }).resolveConnectedContextRuleIds.bind(kit);
      const contextRuleIds = await resolver(entry, undefined, new Map());
      const out = await kit.signAuthEntry(entry.toXDR("base64"), { contextRuleIds });
      return xdr.SorobanAuthorizationEntry.fromXDR(out, "base64");
    },
  };
}

function freighterSigner(address: string): Signer {
  return {
    kind: "freighter",
    address,
    signAuth: async (entry, validUntil) => {
      const { signAuthEntry } = await import("@stellar/freighter-api");
      return authorizeEntry(
        entry,
        async (preimage) => {
          const r = await signAuthEntry(preimage.toXDR("base64"), {
            networkPassphrase: NETWORK_PASSPHRASE,
            address,
          });
          if (r.error || !r.signedAuthEntry) throw new Error(r.error?.message || "Freighter did not sign");
          return { signature: Uint8Array.from(atob(r.signedAuthEntry), (c) => c.charCodeAt(0)), publicKey: address };
        },
        validUntil,
        NETWORK_PASSPHRASE,
      );
    },
  };
}

function msg(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  if (/NotAllowedError|timed out or was not allowed|cancel/i.test(m)) return "Passkey request was cancelled.";
  return m;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // silent restore
  useEffect(() => {
    const kind = localStorage.getItem(KIND_KEY) as Kind | null;
    (async () => {
      try {
        if (kind === "passkey") {
          const kit = await getKit();
          const r = await kit.connectWallet();
          if (r && kit.contractId) setSigner(passkeySigner(kit, kit.contractId));
        } else if (kind === "freighter") {
          const f = await import("@stellar/freighter-api");
          const allowed = await f.isAllowed();
          if (allowed.isAllowed) {
            const { address } = await f.getAddress();
            if (address) setSigner(freighterSigner(address));
          }
        }
      } catch {
        /* stay signed out */
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const createPasskey = useCallback(async (name: string) => {
    setError(null);
    setBusy("Creating your passkey account");
    try {
      const kit = await getKit();
      const r = await kit.createWallet("Turnpot", name || "Ajo member", { autoSubmit: true, nickname: name || undefined });
      if (r.submitResult && !r.submitResult.success) {
        const er = r.submitResult.error as unknown;
        throw new Error(typeof er === "string" ? er : (er as { message?: string })?.message || "Could not create the account");
      }
      if (!kit.contractId) await kit.connectWallet({ contractId: r.contractId, credentialId: r.credentialId });
      localStorage.setItem(KIND_KEY, "passkey");
      rememberName(r.contractId, name);
      setSigner(passkeySigner(kit, r.contractId));
      return r.contractId;
    } catch (e) {
      setError(msg(e));
      throw e;
    } finally {
      setBusy(null);
    }
  }, []);

  const signInPasskey = useCallback(async () => {
    setError(null);
    setBusy("Checking your passkey");
    try {
      const kit = await getKit();
      const r = await kit.connectWallet({ prompt: true });
      if (!r || !kit.contractId) throw new Error("No Turnpot account found for that passkey.");
      localStorage.setItem(KIND_KEY, "passkey");
      setSigner(passkeySigner(kit, kit.contractId));
      return kit.contractId;
    } catch (e) {
      setError(msg(e));
      throw e;
    } finally {
      setBusy(null);
    }
  }, []);

  const connectFreighter = useCallback(async () => {
    setError(null);
    setBusy("Waiting for Freighter");
    try {
      const f = await import("@stellar/freighter-api");
      const c = await f.isConnected();
      if (!c.isConnected) throw new Error("Freighter is not installed in this browser.");
      const acc = await f.requestAccess();
      if (acc.error || !acc.address) throw new Error(acc.error?.message || "Freighter did not share an address.");
      const net = await f.getNetworkDetails();
      if (net.networkPassphrase && net.networkPassphrase !== NETWORK_PASSPHRASE) {
        throw new Error("Switch Freighter to Testnet, then try again.");
      }
      localStorage.setItem(KIND_KEY, "freighter");
      setSigner(freighterSigner(acc.address));
      return acc.address;
    } catch (e) {
      setError(msg(e));
      throw e;
    } finally {
      setBusy(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    const kind = localStorage.getItem(KIND_KEY);
    localStorage.removeItem(KIND_KEY);
    if (kind === "passkey") {
      try {
        const kit = await getKit();
        await kit.disconnect();
      } catch {
        /* ignore */
      }
    }
    setSigner(null);
  }, []);

  const value = useMemo<WalletState>(
    () => ({
      ready,
      signer,
      address: signer?.address ?? null,
      kind: signer?.kind ?? null,
      busy,
      error,
      createPasskey,
      signInPasskey,
      connectFreighter,
      signOut,
      clearError: () => setError(null),
    }),
    [ready, signer, busy, error, createPasskey, signInPasskey, connectFreighter, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}
