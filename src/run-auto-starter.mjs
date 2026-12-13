import { mkdir, readFile, rename, rmdir, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { d10AgentClaimMessage } from '@flop-labs/sdk';
import { evaluateAutoStarter } from './auto-starter.mjs';
import { readClaim, reconcileQueuedClaim } from './claim-record.mjs';
import { submitQueuedClaim } from './claim-queue.mjs';
import { withKeystoreSigner } from './keystore-signer.mjs';

export async function runAutomaticStarter({ address, key, password, cycle }, {
  evaluate = evaluateAutoStarter, submit = submitQueuedClaim, reconcile = reconcileQueuedClaim, now = Date.now
} = {}) {
  if (cycle && (await readClaim(address))?.receipt) return reconcile(address);
  await mkdir('.state', { recursive: true });
  try {
    await mkdir('.state/claim.lock');
  } catch (error) {
    if (error.code === 'EEXIST') return 'locked';
    throw error;
  }
  try {
    const previous = await readClaim(address);
    const readiness = await evaluate(address, { previousClaim: async () => previous });
    if (readiness !== 'starter-candidate') return readiness;

    const keyPath = resolve(key);
    const info = await stat(keyPath);
    if (!info.isFile() || info.size > 65536) return 'invalid-keystore';
    const json = JSON.parse(await readFile(keyPath, 'utf8'));
    const nonce = String(now());
    const message = Buffer.from(d10AgentClaimMessage(address, nonce));
    const signature = await withKeystoreSigner(json, address, password, sign => sign(message));
    const source = 'auto-starter';
    const path = '.state/claim-' + address + '.json';
    const save = async record => {
      await writeFile(path + '.tmp', JSON.stringify({ ...record, address, nonce, source }) + '\n', { mode: 0o600 });
      await rename(path + '.tmp', path);
    };
    await save({ status: 'outcome-unknown', retryAt: new Date(now() + 120000).toISOString() });
    const result = await submit({
      address, nonce,
      sign(expected) {
        if (!Buffer.from(expected).equals(message)) throw new Error('claim message changed');
        return signature;
      }
    });
    await save(result);
    const { status, retryAt, reason, httpStatus, txHash } = result;
    return { status, retryAt, reason, httpStatus, txHash };
  } finally {
    await rmdir('.state/claim.lock');
  }
}
