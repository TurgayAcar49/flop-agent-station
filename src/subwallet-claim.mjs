import { randomUUID } from 'node:crypto';
import { mkdir, rename, rmdir, writeFile } from 'node:fs/promises';
import { claimTestnetAgentFunds, d10AgentClaimMessage } from '@flop-labs/sdk';
import { cryptoWaitReady, decodeAddress, ed25519Verify, sr25519Verify } from '@polkadot/util-crypto';
import { check } from './faucet.mjs';
import { addressPattern, validateNetwork } from './network.mjs';
import { readClaim } from './claim-record.mjs';
import { interpretClaim } from './claim-result.mjs';

export async function verifyClaimSignature(message, address, supplied) {
  if (typeof supplied !== 'string' || !/^0x(?:[a-f0-9]{128}|0[01][a-f0-9]{128})$/i.test(supplied)) return false;
  await cryptoWaitReady();
  const key = decodeAddress(address);
  const bytes = Buffer.from(supplied.slice(2), 'hex');
  const typed = bytes.length === 65;
  const signature = typed ? bytes.subarray(1) : bytes;
  const wrapped = Buffer.concat([Buffer.from('<Bytes>'), message, Buffer.from('</Bytes>')]);
  const algorithms = [ed25519Verify, sr25519Verify];
  const candidates = typed ? [algorithms[bytes[0]]] : algorithms;
  return candidates.some(verify => [message, wrapped].some(payload => {
    try {
      return verify(payload, signature, key);
    } catch {
      return false;
    }
  }));
}

export function createSubWalletClaims({
  address, enabled, verifyNetwork = validateNetwork, availability = check,
  previousClaim = readClaim, send = claimTestnetAgentFunds, now = Date.now
}) {
  let challenge;
  let busy = false;
  return async function handle(action, payload) {
    if (!enabled() || !addressPattern.test(address ?? '')) return { status: 'disabled' };
    if (busy) return { status: 'busy' };
    busy = true;
    try {
      if (action === 'prepare') {
        if (await previousClaim(address)) return { status: 'existing-claim' };
        if ((await availability()).status !== 'open') return { status: 'faucet-unavailable' };
        try {
          await verifyNetwork();
        } catch {
          return { status: 'network-unverified' };
        }
        const nonce = String(now());
        challenge = { id: randomUUID(), nonce, expiresAt: now() + 180000,
          message: Buffer.from(d10AgentClaimMessage(address, nonce), 'utf8') };
        return { status: 'ready', address, id: challenge.id, data: '0x' + challenge.message.toString('hex') };
      }
      if (!challenge || payload?.id !== challenge.id || now() > challenge.expiresAt) {
        return { status: 'challenge-expired' };
      }
      const current = challenge;
      challenge = undefined;
      let validSignature;
      try {
        validSignature = await verifyClaimSignature(current.message, address, payload.signature);
      } catch {
        return { status: 'signature-incompatible' };
      }
      if (!validSignature) return { status: 'signature-incompatible' };
      if (!enabled()) return { status: 'disabled' };
      await mkdir('.state', { recursive: true });
      try {
        await mkdir('.state/claim.lock');
      } catch (error) {
        if (error.code === 'EEXIST') return { status: 'busy' };
        throw error;
      }
      try {
        if (await previousClaim(address)) return { status: 'existing-claim' };
        // The fresh challenge binds the verified network. The SDK checks faucet identity again before POST.
        const path = '.state/claim-' + address + '.json';
        const save = async record => {
          await writeFile(path + '.tmp', JSON.stringify(record) + '\n', { mode: 0o600 });
          await rename(path + '.tmp', path);
        };
        await save({ address, nonce: current.nonce, status: 'outcome-unknown',
          retryAt: new Date(now() + 120000).toISOString(), source: 'subwallet' });
        const result = await send(address, {
          nonce: current.nonce, endpoint: 'https://faucet.flop.network', retryBusy: false, timeout: 12000,
          sign(message) {
            if (!Buffer.from(message).equals(current.message)) throw new Error('claim message changed');
            return payload.signature;
          }
        });
        const httpStatus = Number.isInteger(result.status) && result.status >= 100 && result.status <= 599
          ? result.status : undefined;
        const report = interpretClaim({ success: result.success, body: {
          network: 'testnet', address, nonce: result.nonce, tx_hash: result.txHash,
          transfer: result.transferStatus, finalized: result.transferStatus === 'finalized',
          retry_after_seconds: result.retryAfterSeconds, next_eligible_at: result.nextEligibleAt,
          next_free_at: result.nextFreeAt,
          code: result.status === 429 ? 'RATE_LIMITED' : result.outcome === 'refused' ? 'FAUCET_REFUSED' : undefined
        } }, address, current.nonce, now());
        const reason = typeof result.reason === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(result.reason)
          ? result.reason : undefined;
        const status = report.status === 'refused' && !httpStatus ? 'sdk-refused-before-post' : report.status;
        await save({ ...report, status, source: 'subwallet', reason, httpStatus });
        return { status, retryAt: report.retryAt, reason, httpStatus };
      } finally {
        await rmdir('.state/claim.lock');
      }
    } finally {
      busy = false;
    }
  };
}
