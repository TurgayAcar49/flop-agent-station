import { mkdir, readFile, writeFile, rename, rmdir } from 'node:fs/promises';
import { check } from './faucet.mjs';

await mkdir('.state', { recursive: true });
try {
  await mkdir('.state/monitor.lock');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log(JSON.stringify({ status: 'locked' }));
  process.exit(0);
}

try {
  let previous;
  try {
    previous = JSON.parse(await readFile('.state/snapshot.json', 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Monitor state could not be read');
  }
  const stopped = process.env.FLOP_STOP === 'true';
  const dryRun = process.argv.includes('--dry-run');
  const snapshot = await check(previous, { stopped });
  if (!dryRun) {
    await writeFile('.state/snapshot.tmp', JSON.stringify(snapshot) + '\n');
    await rename('.state/snapshot.tmp', '.state/snapshot.json');
  }
  console.log(JSON.stringify({ status: snapshot.status, checkedAt: snapshot.checkedAt, retryAt: snapshot.retryAt, dryRun }));
  if (!stopped && !dryRun && !process.env.CI && process.env.FLOP_WALLET_ADDRESS) {
    const { readClaim, reconcileQueuedClaim } = await import('./claim-record.mjs');
    try {
      const address = process.env.FLOP_WALLET_ADDRESS;
      const claim = await readClaim(address);
      if (claim?.receipt) {
        const result = await reconcileQueuedClaim(address);
        console.log(JSON.stringify({ operation: 'claim-status', status: result.status, retryAt: result.retryAt }));
      }
    } catch {
      console.log(JSON.stringify({ operation: 'claim-status', status: 'status-unavailable' }));
    }
  }
} finally {
  await rmdir('.state/monitor.lock');
}
