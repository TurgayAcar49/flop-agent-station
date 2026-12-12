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
