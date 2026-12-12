# Security

- Use a dedicated FLOP Testnet key and encrypted keystore. Keep wallet files outside the repository and restrict .env access at the OS level.
- The local signing entry point requires explicit enablement and submission. It checks public faucet status, network identity and RPC genesis before passing arguments with a shell-free child process.
- The public dashboard uses same-origin resources and text nodes for external values. The mailbox projection omits advertised endpoints.
- Workflows use explicit permissions, commit-pinned actions, no signing secrets and a default-branch gate for deployment.
- Preserve .state/claim-*.json and keep one installation responsible for a given wallet. A crash may leave .state/claim.lock behind. Wait until the process has stopped and retain the nonce before clearing a stale lock.
- Paid inference is disabled pending a complete spending boundary covering escrow and fees, independent endpoint proof and settlement verification.
- npm audit checks the dependency lockfile. npm run lint includes a limited credential-pattern check over project implementation and configuration files.
