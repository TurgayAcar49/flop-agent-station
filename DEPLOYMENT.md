# Deployment

1. Create a GitHub repository and push the workspace to the default branch. Review the files before publishing and exclude .env, wallet files and local state.
2. In **Settings > Pages**, select **GitHub Actions** as the source.
3. In **Settings > Secrets and variables > Actions > Variables**, set PUBLISH_DASHBOARD=true to enable publishing. Set MONITOR_ENABLED=true to enable the two-hour schedule. Leave FLOP_STOP unset or set it to false.
4. Open **Actions > Testnet monitor and dashboard** and run it on the default branch. Open the Pages URL from the publish job.
5. To stop all cloud monitoring, set FLOP_STOP=true and cancel active runs. To stop scheduled runs alone, set MONITOR_ENABLED=false. Manual runs remain available unless FLOP_STOP=true.

The schedule runs at UTC minute 23 every two hours. GitHub may delay or drop scheduled runs. Standard runners are free on public repositories within GitHub's usage policies. Private repositories use account quotas. This workflow uses no signing secrets and does not submit transactions.

- [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage)
- [Schedule troubleshooting](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows)
- [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Optional private starter runner

The Private Testnet starter workflow runs only in a trusted private repository on its default branch, using a dedicated Linux self-hosted runner labelled flop-testnet. Keep the public Pages repository on GitHub-hosted read-only monitoring. Do not attach the signing runner to a public repository or allow untrusted users to edit or run workflows on it.

1. Use an always-on Linux host that you control. Register the dedicated runner only with the private deployment repository.
2. Set FLOP_AUTOMATION_DIR in the runner service environment to a persistent directory outside the checkout. Its owner must be the runner service account and its mode must be 0700. Place the local signing .env in it with mode 0600. Use a dedicated Testnet account, an absolute path to its encrypted keystore and the local opt-in variables from .env.example. Keep the encrypted keystore and password on that machine.
3. In the private deployment repository, set FLOP_PRIVATE_STARTER_ENABLED=true and FLOP_STOP=false. Run **Private Testnet starter** manually once to confirm the runner and wallet preflight. The schedule checks at minute 43 every two hours.
4. Keep the persistent .state directory intact. A queued receipt is checked when due. If an attempt has no recoverable receipt, preserve the claim record for investigation. The starter job does not authorize a refill or a second attempt.
5. Stop future jobs with FLOP_STOP=true in repository variables. Cancel an active Actions run if needed. Set FLOP_STOP=true in the runner's local .env to stop the local signing path as well.

The private runner is optional and is not registered by the public deployment. Its wallet state and receipt are never uploaded or cached by the workflow.
