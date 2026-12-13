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

## Manual SubWallet faucet claim

- Added an opt-in localhost sign-and-submit flow using the official SDK message and faucet endpoint. The signing key remains in SubWallet.
- Verified raw and wrapped signature behavior with deterministic test fixtures. A cancelled or incompatible signature sends no claim.
- The local deployment reached the ready signing challenge without broadcasting. The live extension approval and faucet outcome remain pending.

## SubWallet wrapped message compatibility

- The official Testnet faucet web client calls signRaw with type bytes and forwards the returned extension signature unchanged.
- The local verifier now checks the exact D10 message in both direct and standard Substrate-wrapped form. Only the bound wallet signature can reach the official SDK, with its original encoding intact.
- Earlier signed challenges were not submitted. A fresh extension approval is needed.

## Live SubWallet submission

- The first persisted SubWallet attempt returned an SDK refusal with no transaction hash. The older projection discarded the HTTP status, so it cannot prove the POST reached the faucet. No transfer could be verified for that attempt.
- Subsequent responses preserve a sanitized faucet reason code. Browser and local diagnostic output contain no wallet signatures.
- A mocked end-to-end test verified that the wrapped sr25519 signature reaches the SDK unchanged, the attempt is recorded before submission, and a consumed challenge cannot be replayed.

## Faucet eligibility diagnosis

- The official faucet reported a 0.425 FLOP qualifying finalized spend threshold. The configured wallet had 10 free Testnet FLOP and no reserved balance, so it does not qualify through the zero-balance starter condition.
- No authoritative account-level qualifying spend result or historical refusal code was available.
- The local panel now shows the current rule, the last attempted claim state, and available HTTP status and reason codes. The response mapper distinguishes a local SDK refusal before POST from an upstream HTTP refusal. Existing unresolved records prevent an unnecessary new claim.

## Indexed wallet history and inference preview

- The official FLOPScan compute-channel query for the configured agent returned zero direct channels, and its account endpoint reported zero indexed transactions and nonce zero. This does not establish absence of payments attributed through another account.
- Added localhost-only indexed history and an inference budget preview. It requires an explicit fee reserve and checks that the remaining escrow fits a verified signed offer and the total budget fits the wallet balance.
- The reserve is user-provided, not a chain fee quote. Endpoint readiness, exact fee estimates and signer integration are still needed before any paid execution.

## Model catalog and endpoint evidence

- Added the official Testnet gateway catalog and matched model names by registered hash and precision. The parser discards ambiguous labels.
- The live gateway listed 10 model identities. The mailbox returned 100 offers in a sampled page, with no verified venue in that sample. A signed offer alone cannot authorize a payment.
- Paid inference remains gated on a suitable signed offer, a verified live miner endpoint and an enforceable fee and escrow boundary.

## Automatic starter engine

- Added a dry-by-default local and CI preflight for public opening, starter pool budget and zero free-plus-reserved wallet balance. It yields a candidate, not an eligibility guarantee.
- Local execution also requires an explicitly enabled automatic starter, the existing local signing opt-in and a dedicated encrypted keystore. It persists one nonce before submission and blocks any later automated attempt if the wallet has a local claim record.
- The scheduled workflow has an optional read-only wallet check. It has no signing credentials and publishes no wallet state.
- The configured SubWallet address has a prior unresolved attempt. No signed request was sent during this work. Refill policy is not inferred from aggregate limits or wallet balance.

## Queued claim reconciliation

- A local SubWallet submission now records the official asynchronous receipt before returning a queued status.
- The local monitor polls an existing receipt only after its retry time, with a fixed Testnet status URL and no new signature or nonce. The receipt stays in ignored local state, outside the dashboard, logs and CI.
- Tested the queue, retry delay, authenticated status read, finality, transient errors and wrong-network failure using mocked HTTP. The existing refusal has no historical receipt.

## Automated starter receipts

- The opt-in local starter decrypts only a configured encrypted Ed25519 or Sr25519 keystore, checks that it belongs to the configured wallet and signs only the exact D10 message. It locks the key before any POST.
- The same queue transport and retry-aware receipt reconciliation now cover local automatic and SubWallet claims. Automatic execution stops for any existing local claim record.
- Test fixtures verify encryption, wallet binding and rejection of a wrong password. No live claim is authorized for the existing wallet.

## Private scheduled starter runner

- Added an opt-in, private-repository-only GitHub Actions workflow for an always-on Linux runner. Its owner-only state directory stays outside checkout, so queued receipts survive jobs without repository secrets or Actions caches.
- The public repository cannot enqueue a signing runner. The default scheduled monitor remains read-only.
- Actual signing still requires an authorized dedicated Testnet wallet and a registered private runner. Neither was provisioned.
