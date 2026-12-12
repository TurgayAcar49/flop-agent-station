# Architecture

The Node.js monitor reads the official faucet limits over HTTPS, validates network identity and projects public fields into .state/snapshot.json. The monitor acquires a filesystem lock, persists via atomic replacement and applies exponential backoff with jitter and server timing guidance. The scheduled workflow serializes runs and restores public monitor state from Actions cache when available.

The static dashboard reads dist/snapshot.json on the same origin. Its snapshot combines faucet status and a bounded mailbox listing. The build includes the browser files and these public reads. The static site uses hash navigation so it works below a GitHub Pages repository path.

The local wallet path checks the faucet identity and block-zero RPC hash. It delegates signing to the pinned official CLI using a dedicated encrypted keystore. A private lock and persisted nonce protect a single local installation from concurrent submissions or ambiguous transport results. CLI results are projected into a restricted status and transaction hash.

Wallet accounting remains separate from the public site. Amounts from the RPC and mailbox use integer strings in units of 10^-18 FLOP. Public queue counts describe the service as a whole.
