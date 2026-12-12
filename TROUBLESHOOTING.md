# Troubleshooting

- **Network error**. Confirm the official endpoints are reachable from your network. On managed Windows networks, set NODE_OPTIONS=--use-system-ca if your administrator provides the required CA through the system trust store. Keep certificate validation enabled.
- **Faucet is stale or unavailable**. Wait for the next scheduled check or for the monitor's retry timestamp. Global availability may change independently of wallet eligibility.
- **Wallet balance unavailable**. Check the dedicated SS58 address and ensure the official Testnet WebSocket endpoint is reachable.
- **Claim is disabled**. Check FLOP_STOP=false, FLOP_ENABLE_LOCAL_CLAIM=true and the explicit --submit flag. A dry run or CI environment cannot sign.
- **Claim outcome unknown**. Preserve the state. Run the same local command after the retry time to reconcile the stored nonce. Inspect the official explorer if a transaction hash is available.
- **Snapshot unavailable**. Run npm run monitor and npm run build -- --live, then reload the dashboard.
- **Lock after a crash**. Verify no monitor or claim process is running before removing the corresponding empty .state lock directory. Retain the snapshot and claim records.
