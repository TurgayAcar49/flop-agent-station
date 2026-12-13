import { mkdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises';
import { addressPattern } from './network.mjs';
import { readQueuedClaim, receiptPattern } from './claim-queue.mjs';

const hashPattern = /^0x[0-9a-f]{64}$/i;

export async function readClaim(address) {
  if (!addressPattern.test(address ?? '')) throw new Error('invalid-input');
  let claim;
  try {
    claim = JSON.parse(await readFile('.state/claim-' + address + '.json', 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
  if (claim?.address !== address || !/^\d{1,19}$/.test(claim.nonce) ||
      !Number.isFinite(Date.parse(claim.retryAt))) throw new Error('invalid-claim-state');
  return claim;
}

export async function recordClaimTransfer(address, input, verify) {
  await mkdir('.state', { recursive: true });
  try {
    await mkdir('.state/claim.lock');
  } catch (error) {
    if (error.code === 'EEXIST') return { status: 'claim-locked' };
    throw error;
  }
  try {
    const claim = await readClaim(address);
    if (!hashPattern.test(claim?.txHash ?? '')) return { status: 'claim-hash-unavailable' };
    const proof = await verify({ ...input, txHash: claim.txHash, recipient: address });
    if (proof.status === 'verified') {
      const path = '.state/claim-transfer-' + address + '.json';
      const receipt = { ...proof, amount: input.amount, nonce: claim.nonce, checkedAt: new Date().toISOString() };
      await writeFile(path + '.tmp', JSON.stringify(receipt) + '\n', { mode: 0o600 });
      await rename(path + '.tmp', path);
    }
    return proof;
  } finally {
    await rmdir('.state/claim.lock');
  }
}

export async function reconcileQueuedClaim(address, { poll = readQueuedClaim, now = Date.now } = {}) {
  if (!addressPattern.test(address ?? '')) throw new Error('invalid-input');
  await mkdir('.state', { recursive: true });
  try {
    await mkdir('.state/claim.lock');
  } catch (error) {
    if (error.code === 'EEXIST') return { status: 'claim-locked' };
    throw error;
  }
  try {
    const claim = await readClaim(address);
    if (!claim || !receiptPattern.test(claim.receipt ?? '')) return { status: 'claim-receipt-unavailable' };
    if (Date.parse(claim.retryAt) > now()) return { status: 'waiting', retryAt: claim.retryAt };
    const result = await poll(claim.receipt);
    const path = '.state/claim-' + address + '.json';
    const record = { ...claim, ...result, receipt: result.receipt };
    await writeFile(path + '.tmp', JSON.stringify(record) + '\n', { mode: 0o600 });
    await rename(path + '.tmp', path);
    const { status, retryAt, httpStatus, reason, txHash } = result;
    return { status, retryAt, httpStatus, reason, txHash };
  } finally {
    await rmdir('.state/claim.lock');
  }
}

export async function readClaimSummary(address) {
  const claim = await readClaim(address);
  if (!claim) return undefined;
  try {
    const proof = JSON.parse(await readFile('.state/claim-transfer-' + address + '.json', 'utf8'));
    if (proof.status === 'verified' && proof.nonce === claim.nonce && proof.txHash === claim.txHash &&
        hashPattern.test(proof.txHash) && /^\d{1,10}$/.test(proof.block) &&
        Number.isFinite(Date.parse(proof.checkedAt))) {
      return { status: 'reported-transfer-verified', block: proof.block, checkedAt: proof.checkedAt,
        amount: /^\d{1,39}$/.test(proof.amount ?? '') ? proof.amount : undefined };
    }
  } catch (error) {
    if (error.code !== 'ENOENT') return { status: 'record-unavailable' };
  }
  const refusalStatuses = ['refused', 'rate-limited', 'sdk-refused-before-post', 'outcome-unknown', 'queued'];
  if (refusalStatuses.includes(claim.status)) {
    return { status: claim.status,
      reason: typeof claim.reason === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(claim.reason) ? claim.reason : undefined,
      httpStatus: Number.isInteger(claim.httpStatus) && claim.httpStatus >= 100 && claim.httpStatus <= 599
        ? claim.httpStatus : undefined,
      retryAt: claim.retryAt
    };
  }
  return { status: 'awaiting-transfer-verification' };
}
