// End-to-end test of the passkey path, with a SOFTWARE authenticator standing in
// for Face ID / fingerprint. Same code path as the app:
//   smart-account-kit creates a passkey smart account -> deploy goes through /api/relay
//   test USDC -> create_circle signed by the passkey -> relay pays the fee.
// Run the app first (npm run dev), then: node scripts/passkey-e2e.mjs

import { webcrypto, createHash, randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  TransactionBuilder,
  inspectAuthEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { SmartAccountKit, MemoryStorage } from "smart-account-kit";

const APP = process.env.APP_URL || "http://localhost:3000";
const ORIGIN = new URL(APP).origin;
const RP_ID = new URL(APP).hostname;
const PASS = "Test SDF Network ; September 2015";
const RPC = "https://soroban-testnet.stellar.org";
const ids = existsSync("contracts.testnet.json") ? JSON.parse(readFileSync("contracts.testnet.json", "utf8")) : {};
const AJO = ids.ajo, TUSDC = ids.tusdc, SPONSOR = ids.sponsor;
const server = new rpc.Server(RPC);

const b64u = (b) => Buffer.from(b).toString("base64url");
const subtle = webcrypto.subtle;

// ---- software authenticator ----
const keyPair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const rawPub = new Uint8Array(await subtle.exportKey("raw", keyPair.publicKey));
const credId = randomBytes(16);

function derFromP1363(sig) {
  // low-S normalise, then DER encode
  const n = BigInt("0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551");
  let r = BigInt("0x" + Buffer.from(sig.slice(0, 32)).toString("hex"));
  let s = BigInt("0x" + Buffer.from(sig.slice(32)).toString("hex"));
  if (s > n / 2n) s = n - s;
  const enc = (x) => {
    let h = x.toString(16);
    if (h.length % 2) h = "0" + h;
    let b = Buffer.from(h, "hex");
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
    return Buffer.concat([Buffer.from([0x02, b.length]), b]);
  };
  const body = Buffer.concat([enc(r), enc(s)]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

let counter = 1;
const webAuthn = {
  async startRegistration({ optionsJSON }) {
    return {
      id: b64u(credId),
      rawId: b64u(credId),
      type: "public-key",
      response: {
        publicKey: b64u(rawPub),
        clientDataJSON: b64u(JSON.stringify({ type: "webauthn.create", challenge: optionsJSON.challenge, origin: ORIGIN })),
        attestationObject: "",
        transports: ["internal"],
        publicKeyAlgorithm: -7,
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  },
  async startAuthentication({ optionsJSON }) {
    const rpIdHash = createHash("sha256").update(optionsJSON.rpId || RP_ID).digest();
    const ctr = Buffer.alloc(4);
    ctr.writeUInt32BE(counter++);
    const authData = Buffer.concat([rpIdHash, Buffer.from([0x05]), ctr]); // UP + UV
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: optionsJSON.challenge, origin: ORIGIN, crossOrigin: false }));
    const signed = Buffer.concat([authData, createHash("sha256").update(clientData).digest()]);
    const sig = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, signed));
    return {
      id: b64u(credId),
      rawId: b64u(credId),
      type: "public-key",
      response: {
        authenticatorData: b64u(authData),
        clientDataJSON: b64u(clientData),
        signature: b64u(derFromP1363(sig)),
        userHandle: undefined,
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    };
  },
};

const kit = new SmartAccountKit({
  rpcUrl: RPC,
  networkPassphrase: PASS,
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  relayerUrl: `${APP}/api/relay`,
  storage: new MemoryStorage(),
  rpId: RP_ID,
  rpName: "Turnpot",
  allowedOrigins: [ORIGIN],
  webAuthn,
});

console.log("1. creating passkey smart account through the relay…");
const created = await kit.createWallet("Turnpot", "e2e tester", { autoSubmit: true });
if (created.submitResult && !created.submitResult.success) {
  console.error(created.submitResult);
  process.exit(1);
}
const me = created.contractId;
console.log("   account", me, created.submitResult?.hash ?? "");
if (!kit.contractId) await kit.connectWallet({ contractId: me, credentialId: created.credentialId });

async function call(contract, method, args) {
  const tx = new TransactionBuilder(new Account(SPONSOR, "0"), { fee: BASE_FEE, networkPassphrase: PASS })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  const auth = [];
  for (const e of sim.result.auth ?? []) {
    if (inspectAuthEntry(e).address !== me) throw new Error("unexpected signer");
    const contextRuleIds = await kit.resolveConnectedContextRuleIds(e, undefined, new Map());
    auth.push(xdr.SorobanAuthorizationEntry.fromXDR(await kit.signAuthEntry(e.toXDR("base64"), { contextRuleIds }), "base64"));
  }
  const res = await fetch(`${APP}/api/relay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ func: tx.operations[0].func.toXDR("base64"), auth: auth.map((a) => a.toXDR("base64")) }),
  });
  const body = await res.json();
  if (!body.success) throw new Error(`${method}: ${body.message}`);
  return body.data.hash;
}

{
  const r = await fetch(`${APP}/api/usdc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: me }) });
  const j = await r.json();
  if (!j.success) throw new Error("usdc: " + j.message);
  console.log("2. test USDC", j.data.hash);
}
const h = await call(AJO, "create_circle", [
  new Address(me).toScVal(),
  nativeToScVal("Passkey test circle", { type: "string" }),
  new Address(ids.blend_usdc).toScVal(),
  nativeToScVal(10n * 10_000_000n, { type: "i128" }),
  nativeToScVal(300n, { type: "u64" }),
  nativeToScVal(3, { type: "u32" }),
  nativeToScVal(10n * 10_000_000n, { type: "i128" }),
  xdr.ScVal.scvVoid(),
  nativeToScVal("Passkey tester", { type: "string" }),
]);
const t = await server.getTransaction(h);
console.log("3. create_circle signed by passkey", h, "-> circle", t.returnValue ? scValToNative(t.returnValue) : "?");
console.log("PASS: passkey account, sponsored deploy, passkey-signed contract call.");
