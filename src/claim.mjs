import { mkdir, writeFile, rename, rmdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { check } from './faucet.mjs';
import { addressPattern, runCli, validateNetwork } from './network.mjs';
import { interpretClaim } from './claim-result.mjs';
import { readClaim, reconcileQueuedClaim } from './claim-record.mjs';
import { evaluateAutoStarter } from './auto-starter.mjs';

const automatic = process.argv.includes('--automatic');
const submitting = process.argv.includes('--submit') && !process.argv.includes('--dry-run');

async function claim() {
  if (process.argv.includes('--status')) {
    if (submitting || process.env.FLOP_STOP === 'true') return 'disabled';
    return reconcileQueuedClaim(process.env.FLOP_WALLET_ADDRESS);
  }
  if (automatic && !submitting) {
    return evaluateAutoStarter(process.env.FLOP_WALLET_ADDRESS, { stopped: process.env.FLOP_STOP === 'true' });
  }
  if (automatic && process.env.FLOP_ENABLE_AUTO_STARTER !== 'true') return 'disabled';
  if (process.env.FLOP_STOP !== 'false' || process.env.FLOP_ENABLE_LOCAL_CLAIM !== 'true' ||
      !submitting || process.env.CI) {
    return 'disabled';
  }
  const { FLOP_WALLET_ADDRESS: address, FLOP_KEYSTORE: key, FLOP_KEY_PASSWORD: password } = process.env;
  if (!address || !addressPattern.test(address) || !key || !password) return 'configuration-required';
  await mkdir('.state', { recursive: true });
  try {
    await mkdir('.state/claim.lock');
  } catch (error) {
    if (error.code === 'EEXIST') return 'locked';
    throw error;
  }
  try {
    const path = '.state/claim-' + address + '.json';
    const previous = await readClaim(address);
    if (automatic) {
      const readiness = await evaluateAutoStarter(address, { previousClaim: async () => previous });
      if (readiness !== 'starter-candidate') return readiness;
    }
    if (previous?.source === 'subwallet') return 'existing-subwallet-claim';
    if (previous?.status === 'faucet-reported-finalized') return previous.status;
    if (previous && Date.parse(previous.retryAt) > Date.now()) return 'waiting';
    if (!automatic) {
      const limits = await check();
      if (limits.status !== 'open') return limits.status;
      await validateNetwork();
    }
    const nonce = previous?.nonce ?? String(Date.now());
    const save = async record => {
      await writeFile(path + '.tmp', JSON.stringify(record) + '\n', { mode: 0o600 });
      await rename(path + '.tmp', path);
    };
    await save({ address, nonce, status: 'outcome-unknown', retryAt: new Date(Date.now() + 120000).toISOString() });
    const result = await runCli(['--keystore', resolve(key), '--password-env', 'FLOP_KEY_PASSWORD',
      'faucet', 'request', address, '--endpoint', 'https://faucet.flop.network', '--nonce', nonce], password);
    const report = interpretClaim(result, address, nonce);
    await save(report);
    return report.status;
  } finally {
    await rmdir('.state/claim.lock');
  }
}

try {
  const result = await claim();
  const report = typeof result === 'string' ? { status: result } : result;
  console.log(JSON.stringify({ operation: automatic ? 'auto-starter' : 'local-claim', ...report }));
} catch {
  console.log(JSON.stringify({ operation: automatic ? 'auto-starter' : 'local-claim', status: 'blocked' }));
  process.exitCode = 1;
}
