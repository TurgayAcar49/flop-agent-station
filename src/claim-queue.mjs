import { D10_AGENT_CLAIM_PATH, d10AgentClaimMessage, getFaucetChainInfo } from '@flop-labs/sdk';
import { genesis, retryDelay } from './faucet.mjs';

export const claimOrigin = 'https://faucet.flop.network';
export const receiptPattern = /^0x[0-9a-f]{32}$/;
const hashPattern = /^0x[0-9a-f]{64}$/i;
const reasonPattern = /^[a-z][a-z0-9_]{0,63}$/;

async function decode(response, previousReceipt, now) {
  const body = await response.json().catch(() => ({}));
  const reason = reasonPattern.test(body?.reason ?? '') ? body.reason : undefined;
  const seconds = body?.retryAfterSeconds;
  const header = response.headers.get('retry-after') ??
    (Number.isSafeInteger(seconds) && seconds >= 0 ? String(seconds) : null);
  const retryAt = new Date(Math.min(8.64e15, now + retryDelay(header, 1, now))).toISOString();
  const base = { httpStatus: response.status, reason, retryAt };
  if (response.status === 202 && body.success === false && body.status === 'pending' &&
      receiptPattern.test(body.receipt ?? '') && (!previousReceipt || previousReceipt === body.receipt)) {
    return { ...base, status: 'queued', receipt: body.receipt };
  }
  if (response.status === 200 && body.success === true && hashPattern.test(body.txHash ?? '') &&
      ['included', 'finalized'].includes(body.status)) {
    return { ...base, status: body.status === 'finalized' ? 'faucet-reported-finalized' : 'transaction-reported',
      txHash: body.txHash, receipt: body.status === 'included' ? previousReceipt : undefined };
  }
  if (previousReceipt && !(response.status === 502 && reason === 'transfer_failed')) {
    return { ...base, status: 'queued', receipt: previousReceipt };
  }
  if (response.status === 429) return { ...base, status: 'rate-limited' };
  if ((response.status === 502 && reason === 'transfer_failed') ||
      (response.status >= 400 && response.status < 500 && response.status !== 408)) {
    return { ...base, status: 'refused' };
  }
  return { ...base, status: 'outcome-unknown' };
}

export async function submitQueuedClaim({ address, nonce, sign }, {
  request = fetch, chainInfo = getFaucetChainInfo, now = Date.now
} = {}) {
  const time = now();
  let signature;
  try {
    const chain = await chainInfo({ network: 'testnet', endpoint: claimOrigin, timeout: 10000 });
    if (chain.network !== 'testnet' || chain.genesisHash !== genesis || chain.asyncClaims !== true) {
      throw new Error('async-claim-unverified');
    }
    signature = await sign(Buffer.from(d10AgentClaimMessage(address, nonce)));
  } catch {
    return { status: 'sdk-refused-before-post', retryAt: new Date(time + 120000).toISOString() };
  }
  try {
    const response = await request(claimOrigin + D10_AGENT_CLAIM_PATH, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address, nonce, signature, async: true })
    });
    return await decode(response, undefined, now());
  } catch {
    return { status: 'outcome-unknown', retryAt: new Date(now() + 120000).toISOString() };
  }
}

export async function readQueuedClaim(receipt, { request = fetch, now = Date.now } = {}) {
  if (!receiptPattern.test(receipt ?? '')) throw new Error('invalid-receipt');
  try {
    const response = await request(claimOrigin + D10_AGENT_CLAIM_PATH + '/status', {
      headers: { Authorization: 'Bearer ' + receipt }, redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    return await decode(response, receipt, now());
  } catch {
    return { status: 'queued', receipt, retryAt: new Date(now() + 120000).toISOString() };
  }
}
