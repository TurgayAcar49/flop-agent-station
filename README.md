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

For a local balance lookup, set FLOP_WALLET_ADDRESS in .env and run npm run balance. The result uses 18 decimal places and stays in the local terminal.

## Local Testnet claim

Generate an encrypted keystore for a dedicated Testnet wallet outside the project directory with the pinned CLI after installing dependencies.

```sh
npx --no-install flop --offline keys generate --out /secure/path/station-keystore.json --password-env FLOP_KEY_PASSWORD
```

Supply FLOP_KEY_PASSWORD to the shell through your password manager or another secure local method. Set FLOP_WALLET_ADDRESS and FLOP_KEYSTORE (a file path) in a private environment, then set FLOP_STOP=false and FLOP_ENABLE_LOCAL_CLAIM=true. Use npm run claim -- --submit to authorize one wallet claim. FLOP_STOP=true prevents subsequent execution. Stop an in-progress command locally with Ctrl+C and preserve state.

The tool reconciles the same nonce after a refused, rate-limited or ambiguous response and stops signing once the faucet reports finality. It has no automated refill path. Preserve the per-wallet state file and reconcile any in-flight claim before using another client or installation. The state records faucet-reported finality without independently proving the transaction.

## Scope

Wallet or DID eligibility and queue position are unavailable through the verified public reads. The remote workflow performs public monitoring only. Paid inference, settlement verification, receipt history and voucher accounting remain unavailable. Mailbox entries are advertised terms. A miner signature and live endpoint need independent verification before funding.

The public limits and some documentation currently disagree on the wallet cap. The tool displays documented schema fields for global monitoring and leaves wallet policy enforcement to the official faucet. Voucher data cannot establish any entitlement to Mainnet rewards.

## References

- [FLOP official links and network identity](https://docs.flop.network/docs/official-links)
- [Official CLI package](https://www.npmjs.com/package/@flop-labs/cli)
- [Signed miner offers and endpoint verification](https://docs.flop.network/docs/send-to-specific-miner)
- [FLOP PR Reviewer reference project](https://github.com/Dnyelfy/flop-pr-reviewer), MIT. Reviewed for design context. This implementation uses original source.
- [Deployment](DEPLOYMENT.md) and [troubleshooting](TROUBLESHOOTING.md)
