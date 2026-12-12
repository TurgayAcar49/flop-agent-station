import { retryDelay } from './faucet.mjs';

export function interpretClaim(result, address, nonce, now = Date.now()) {
  const body = result.body;
  const matches = body?.network === 'testnet' && body.address === address && String(body.nonce) === nonce;
  const hash = matches && /^0x[0-9a-f]{64}$/i.test(body.tx_hash) ? body.tx_hash : undefined;
  const providerFinalized = result.success && hash && body.finalized === true && body.transfer === 'finalized';
  const retry = matches && Number.isSafeInteger(body.retry_after_seconds) && body.retry_after_seconds >= 0
    ? String(body.retry_after_seconds) : null;
  const dated = [body?.next_eligible_at, body?.next_free_at].map(Date.parse).filter(Number.isFinite);
  const wait = Math.min(8.64e15, Math.max(now + retryDelay(retry, 1, now), ...(matches ? dated : [])));
  return {
    address, nonce, txHash: hash,
    status: providerFinalized ? 'faucet-reported-finalized' :
      hash ? 'transaction-reported' : matches && body.code === 'RATE_LIMITED' ? 'rate-limited' :
      matches && body.code === 'FAUCET_REFUSED' ? 'refused' : 'outcome-unknown',
    retryAt: new Date(wait).toISOString()
  };
}
