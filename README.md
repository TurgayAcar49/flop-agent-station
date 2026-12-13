# FLOP Agent Station

A dashboard and operator toolkit for FLOP Testnet. It reads the official faucet's shared queue, distribution limits and cooldown, and lists mailbox offers. The scheduled workflow can publish a read-only snapshot. A local command can read a wallet balance via the official RPC, and an opt-in command wraps the official CLI for a single dedicated wallet claim.

## Run locally

Use Node.js 24 and npm. Install the lockfile dependencies and generate a fresh snapshot.

```sh
npm ci --ignore-scripts
npm run monitor
npm run build -- --live
npm start
```

Open [the local dashboard](http://127.0.0.1:4173). Rerun the monitor and build to update the snapshot, then select **Refresh snapshot**. A dry run reads public limits without replacing the saved snapshot.

```sh
npm run monitor -- --dry-run
npm run lint
npm test
npm audit --audit-level=high
```

For a local balance lookup, set FLOP_WALLET_ADDRESS in .env and run npm run balance. The CLI result uses 18 decimal places. The local dashboard shows the configured wallet free balance after refresh. The published snapshot contains only public network data.

## Local Testnet claim

Generate an encrypted keystore for a dedicated Testnet wallet outside the project directory with the pinned CLI after installing dependencies.

```sh
npx --no-install flop --offline keys generate --out /secure/path/station-keystore.json --password-env FLOP_KEY_PASSWORD
```

Supply FLOP_KEY_PASSWORD to the shell through your password manager or another secure local method. Set FLOP_WALLET_ADDRESS and FLOP_KEYSTORE (a file path) in a private environment, then set FLOP_STOP=false and FLOP_ENABLE_LOCAL_CLAIM=true. Use npm run claim -- --submit to authorize one wallet claim. FLOP_STOP=true prevents subsequent execution. Stop an in-progress command locally with Ctrl+C and preserve state.

The tool reconciles the same nonce after a refused, rate-limited or ambiguous response and stops signing once the faucet reports finality. It has no automated refill path. Preserve the per-wallet state file and reconcile any in-flight claim before using another client or installation. The state records faucet-reported finality without independently proving the transaction.

## Verify a finalized transfer

Find the block number, transaction hash, sender, recipient and amount in the [Testnet explorer](https://testnet.flopscan.io/). Pass the expected amount in raw units, where 1 FLOP is 1000000000000000000 raw units. When the local wallet address is configured, the recipient flag is optional.

```sh
npm run verify-transfer -- --block BLOCK --tx TX_HASH --sender SENDER --recipient RECIPIENT --raw-amount 1000000000000000000
```

The command queries the official Testnet RPC, checks the pinned genesis and finalized height, then matches a successful extrinsic and transfer event in the same execution phase. The supplied sender, recipient and amount must all match. The command uses public chain data and does not submit a transaction.

For a recorded faucet claim, run the verifier with --claim, --block, --sender and --raw-amount. The command reads the expected transaction hash and recipient from the local claim record, then saves any matching transfer proof for that nonce. The faucet protocol supplies no authenticated request-to-transaction binding. This proof confirms the reported transfer on chain.

On the local **Auto Faucet** page, **Connect SubWallet** opens the extension's account-sharing prompt in a browser with SubWallet enabled. The shared accounts stay in memory on that page. To enable the manual browser claim, set FLOP_ENABLE_SUBWALLET_CLAIM=true locally, restart the server, and select **Sign Testnet faucet claim**. Review the FLOP Testnet faucet message in SubWallet. The server verifies either the exact official SDK message or the standard Substrate bytes envelope around that message. It forwards the original matching extension signature unchanged, as the official faucet web client does. An existing or ambiguous claim record blocks a new nonce. If the faucet returns a queued receipt, wait until the displayed retry time and run npm run claim -- --status. This uses the existing receipt for a read-only check. It does not request another signature. Stop the signing interface with FLOP_STOP=true and restart the server. Signing is unavailable in the static Pages deployment and in CI.

## Check a signed miner offer

In the local Miner Explorer, enter an escrow ceiling and select Verify signed offer. The same read-only check is also available from the CLI using a miner account, model hash and precision from Miner Explorer. Supply a maximum acceptable minimum escrow in FLOP. The command checks signed terms against finalized Testnet state through the official SDK. Endpoint readiness and transaction fees require separate checks before funding.

```sh
npm run verify-offers -- --miner MINER --model-hash MODEL_HASH --precision 2 --max-flop 20
```

## Automatic starter preflight

Run npm run auto-faucet for a read-only preflight. A starter candidate has no local claim record, a zero free-plus-reserved Testnet balance and an open starter pool. The faucet makes the final eligibility decision. Funded wallets and refills require qualifying spend evidence.

To allow a single local automatic starter attempt, configure the dedicated encrypted Testnet keystore as described above and set FLOP_ENABLE_AUTO_STARTER=true in addition to the local claim opt-in. A trusted local scheduler can run npm run auto-faucet -- --submit. The engine preserves the claim record before making the request and blocks a second automated attempt for that wallet. Leave the record in place to reconcile a pending or uncertain result.

The scheduled GitHub workflow is read-only. A repository owner can optionally set FLOP_MONITOR_WALLET to a public SS58 address for a preflight status in Actions logs. A hosted runner does not have local claim history, so a candidate result there gives no indication of pending claims. The default leaves wallet data local.

## Scope

Wallet or DID eligibility and queue position are unavailable through the verified public reads. The remote workflow performs public monitoring and optional read-only starter preflight. Paid inference, automated settlement verification, receipt history and voucher accounting remain unavailable. Mailbox entries are advertised terms. A miner signature and live endpoint need independent verification before funding.

The public limits and some documentation currently disagree on the wallet cap. The tool displays documented schema fields for global monitoring and leaves wallet policy enforcement to the official faucet. Voucher data cannot establish any entitlement to Mainnet rewards.

## References

- [FLOP official links and network identity](https://docs.flop.network/docs/official-links)
- [Official CLI package](https://www.npmjs.com/package/@flop-labs/cli)
- [Signed miner offers and endpoint verification](https://docs.flop.network/docs/send-to-specific-miner)
- [FLOP PR Reviewer reference project](https://github.com/Dnyelfy/flop-pr-reviewer), MIT. Reviewed for design context. This implementation uses original source.
- [Deployment](DEPLOYMENT.md) and [troubleshooting](TROUBLESHOOTING.md)
