# Progress

## Implemented

- Verified official Testnet faucet limits and chain identity, RPC genesis, mailbox schema, and CLI 0.12.0 identity and requirements.
- Added faucet monitoring, persistent snapshots, retry hints, backoff, queue and freshness gates, dry runs and emergency stop.
- Added a local opt-in claim wrapper with durable nonce reconciliation and a private balance command.
- Added six dashboard views, CI, serialized scheduled monitoring and opt-in GitHub Pages publishing.
- Reviewed the MIT-licensed FLOP PR Reviewer design without reusing its code.

## Verified

- 13 automated tests passed, together with syntax and credential-pattern checks.
- Both workflow YAML documents validated locally.
- The live faucet returned an open, schema-valid snapshot. Live Testnet reads returned a balance and 20 mailbox offers.
- Local dashboard assets and snapshot returned HTTP 200. The lockfile dry-run and npm audit completed with zero reported vulnerabilities.

## Pending

- No credential-backed operation was performed. Unattended claiming, independent transaction proof, paid inference, historical accounting and voucher verification are tracked in TASKS.md.
- The workspace was initially empty and WSL access was denied. Development used Node.js 24 in the Windows workspace.
- The initial source is published at https://github.com/TurgayAcar49/flop-agent-station and the public dashboard runs on GitHub Pages. Scheduled read-only monitoring is enabled.

## GitHub destination

- Account designated by the user: https://github.com/TurgayAcar49
- Repository and Pages setup completed after account authorization.

## Local SubWallet balance

- Added a loopback-only dashboard balance read, using the same validated Testnet RPC path as the CLI. Public build artifacts contain no user wallet address or balance.

## Finalized transfer verification

- Added an RPC-based verifier that binds the extrinsic, success event, sender, recipient and amount to a finalized block.
- Verified an existing public transfer at Testnet block 1322481 and confirmed that a block above the finalized head is rejected.
- All 17 tests passed. No signed claim was sent.

## Claim transfer evidence and SubWallet connection

- Added verification for a transaction hash saved by the local faucet claim command. The proof is associated with the stored nonce and displayed only on localhost.
- Added a localhost-only SubWallet account-sharing control. Its user-consent flow does not request signatures or keys.
- The official SDK describes an unauthenticated request-to-transaction linkage. The panel labels the evidence as a verified transfer rather than a verified grant.

## Signed miner offers

- Added a signer-free command for the official mailbox and finalized Testnet state. The command enforces an exact escrow ceiling and projects an allowlist of fields.
- Tested expired and over-budget results, plus an empty result at live finality. An empty result never authorizes spending.
- The live Testnet runtime metadata exposed no voucher-named storage. Voucher tracking remains pending a verified source.

## Release preparation

- Fixed cross-site navigation to the local dashboard while protecting localhost-only data endpoints.
- Added a budgeted, read-only signed offer check in local Miner Explorer and displayed the latest verified incoming transfer in Voucher Tracker.
- Unattended claims still lack a verified wallet-specific preflight. The application does not enable paid inference without a verified endpoint and an enforceable spending boundary, or show voucher amounts without an authoritative source.
