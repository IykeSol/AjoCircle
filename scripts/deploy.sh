#!/usr/bin/env bash
# Builds, deploys and initialises the Turnpot contracts on Stellar TESTNET.
# Writes the contract IDs to .env.local (NEXT_PUBLIC_*) and contracts.testnet.json.
#
# Needs: Rust + wasm32v1-none target, Stellar CLI (stellar) on PATH.
# Keys used (created and funded by Friendbot if missing, testnet only):
#   ajo-admin    deploys contracts, admin of tUSDC
#   ajo-sponsor  pays fees for users through /api/relay
set -euo pipefail

cd "$(dirname "$0")/.."
STELLAR="${STELLAR:-stellar}"
NET=testnet

for k in ajo-admin ajo-sponsor; do
  if ! $STELLAR keys address "$k" >/dev/null 2>&1; then
    echo "Creating and funding testnet key $k"
    $STELLAR keys generate "$k" --network $NET --fund
  else
    $STELLAR keys fund "$k" --network $NET >/dev/null 2>&1 || true
  fi
done
ADMIN=$($STELLAR keys address ajo-admin)
SPONSOR=$($STELLAR keys address ajo-sponsor)

echo "Building contracts"
$STELLAR contract build

echo "Deploying tUSDC (test token, no value)"
TOKEN_ID=$($STELLAR contract deploy --network $NET --source ajo-admin \
  --wasm target/wasm32v1-none/release/tusdc.wasm --alias tusdc -- --admin "$ADMIN" | tail -1)

echo "Deploying Ajo circle contract"
AJO_ID=$($STELLAR contract deploy --network $NET --source ajo-admin \
  --wasm target/wasm32v1-none/release/ajo.wasm --alias ajo -- --admin "$ADMIN" | tail -1)

# Blend's public testnet lending pool (USDC reserve), for "earn while you wait" circles.
# Addresses: github.com/blend-capital/blend-utils testnet.contracts.json
BLEND_POOL="${BLEND_POOL:-CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF}"
echo "Approving Blend pool $BLEND_POOL"
$STELLAR contract invoke --network $NET --source ajo-admin --id "$AJO_ID" -- set_pool --pool "$BLEND_POOL" --allowed true >/dev/null

# Pre-pay the code + instance TTL (about 115 days). Without this, the first user
# call would pay rent for the whole 17 KB wasm and blow the sponsor's fee cap.
echo "Extending contract TTLs"
for id in "$AJO_ID" "$TOKEN_ID"; do
  $STELLAR contract extend --network $NET --source ajo-admin --id "$id" --ledgers-to-extend 2000000 --durability persistent >/dev/null
done
for w in ajo tusdc; do
  H=$($STELLAR contract upload --network $NET --source ajo-admin --wasm target/wasm32v1-none/release/$w.wasm | tail -1)
  $STELLAR contract extend --network $NET --source ajo-admin --wasm-hash "$H" --ledgers-to-extend 2000000 --durability persistent >/dev/null
done

cat > contracts.testnet.json <<EOF
{
  "network": "testnet",
  "ajo": "$AJO_ID",
  "tusdc": "$TOKEN_ID",
  "blend_pool": "$BLEND_POOL",
  "blend_usdc": "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
  "admin": "$ADMIN",
  "sponsor": "$SPONSOR"
}
EOF

SPONSOR_SECRET=$($STELLAR keys show ajo-sponsor)
touch .env.local
# drop old values, keep anything else the user set
grep -vE '^(NEXT_PUBLIC_AJO_CONTRACT_ID|NEXT_PUBLIC_TUSDC_CONTRACT_ID|SPONSOR_SECRET)=' .env.local > .env.local.tmp || true
mv .env.local.tmp .env.local
{
  echo "NEXT_PUBLIC_AJO_CONTRACT_ID=$AJO_ID"
  echo "NEXT_PUBLIC_TUSDC_CONTRACT_ID=$TOKEN_ID"
  echo "SPONSOR_SECRET=$SPONSOR_SECRET"
} >> .env.local

echo
echo "Ajo contract : $AJO_ID"
echo "tUSDC token  : $TOKEN_ID"
echo "Sponsor      : $SPONSOR"
echo "Wrote .env.local and contracts.testnet.json"
