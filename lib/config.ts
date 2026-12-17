// Public, non-secret configuration. Defaults point at the Turnpot testnet deployment
// so a fresh clone works without editing anything. Override in .env.local.

export const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://soroban-testnet.stellar.org";

export const AJO_ID =
  process.env.NEXT_PUBLIC_AJO_CONTRACT_ID || "CCNVGZA6OLKRAQBELE7BF7VY7ERLNLQSQN7SHBFPS4DNPYIQ7FR26XOS";
export const TUSDC_ID =
  process.env.NEXT_PUBLIC_TUSDC_CONTRACT_ID || "CAEZZHMKHKFUJ3HZLMZRGRHEGBX2AYFWD6BTJ6XFIBARMDPMCL4D26PN";

/** The fee sponsor's public key. Used as the transaction source when simulating. */
export const SPONSOR_PUBLIC =
  process.env.NEXT_PUBLIC_SPONSOR_ADDRESS || "GDNZFIZXBKDAWVLNFDG6NYNJOLE54T5ABNNYTARNYZMFBDIJUJDN23QQ";

// OpenZeppelin smart accounts (passkeys), from stellar/smart-account-kit testnet defaults.
export const ACCOUNT_WASM_HASH = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
export const ACCEPTED_WASM_HASHES = [
  "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  "203e2970d9fed24fb5fca2e0aeebb3c1e4648b76dd6601567178e6474c9fec6f",
  "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a",
];
export const WEBAUTHN_VERIFIER = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";

export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const DECIMALS = 7;
export const UNIT = 10_000_000n;

/** Rough naira estimate for 1 USD. Shown only as an estimate. */
export const NGN_PER_USD = Number(process.env.NEXT_PUBLIC_NGN_PER_USD || 1550);

// Blend (blend.capital) public TESTNET deployment, for "earn while you wait" circles.
// From github.com/blend-capital/blend-utils testnet.contracts.json
export const BLEND_POOL = process.env.NEXT_PUBLIC_BLEND_POOL || "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";
export const BLEND_USDC = process.env.NEXT_PUBLIC_BLEND_USDC || "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";
