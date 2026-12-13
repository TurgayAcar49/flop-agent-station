export const faucet = 'https://faucet.flop.network/limits';
export const rpc = 'wss://testnet.flop.network';
export const genesis = '0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';

const count = value => Number.isSafeInteger(value) && value >= 0;
const amount = value => typeof value === 'string' && /^\d{1,30}(\.\d{1,18})?$/.test(value);
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const optionalDate = value => value === null || date(value);

export function parseLimits(body, now = Date.now()) {
  if (body?.network !== 'testnet' || body.claimService?.genesisHash !== genesis ||
      body.claimService.rpc !== rpc) throw new Error('invalid-network');
  const { faucet, claimService } = body;
  const queue = faucet?.agent?.queue;
  const cap = faucet?.dailyCap;
  const agent = faucet?.agent;
  if (!date(body.asOf) || typeof body.stale !== 'boolean' ||
      typeof body.signingHeld !== 'boolean' || typeof claimService.indexerReady !== 'boolean' ||
      typeof faucet?.status !== 'string' || typeof faucet.funded !== 'boolean' ||
      !count(faucet.pendingGrants) || !queue || !count(queue.waiting) ||
      !count(queue.capacity) || typeof queue.accepting !== 'boolean' ||
      !amount(cap?.remainingFlop) || !optionalDate(cap.nextFreeAt) ||
      !count(agent.cooldownSeconds) || !count(agent.grantFlop) || !count(agent.refillFlop) ||
      !amount(agent.minimumRefillSpendFlop) || agent.claimPath !== '/v1/testnet/agent-claims') {
    throw new Error('invalid-response');
  }
  const age = now - Date.parse(body.asOf);
  const stale = body.stale || age > 300_000 || age < -60_000;
  const open = !stale && faucet.status === 'open' && faucet.funded && claimService.indexerReady &&
    !body.signingHeld && queue.accepting && queue.waiting < queue.capacity && Number(cap.remainingFlop) > 0;
  return {
    sourceTime: body.asOf, status: stale ? 'stale' : open ? 'open' : 'unavailable',
    queue: { waiting: queue.waiting, capacity: queue.capacity, accepting: queue.accepting },
    pendingGrants: faucet.pendingGrants, remainingFlop: cap.remainingFlop,
    nextCapacityAt: cap.nextFreeAt, cooldownSeconds: agent.cooldownSeconds,
    starterFlop: agent.grantFlop, refillFlop: agent.refillFlop,
    starterRemainingFlop: amount(agent.pools?.ordinaryStarter?.remainingFlop)
      ? agent.pools.ordinaryStarter.remainingFlop : undefined,
    starterRequiresZeroBalanceOrSpend: agent.starterRequiresZeroBalanceOrSpend === true,
    minimumRefillSpendFlop: agent.minimumRefillSpendFlop
  };
}

export function retryDelay(header, failures, now, random = Math.random) {
  const supplied = header && (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now);
  const backoff = Math.min(3_600_000, 60_000 * 2 ** Math.min(Math.max(failures - 1, 0), 6));
  return Math.max(backoff + Math.floor(random() * backoff / 4), Number.isFinite(supplied) ? supplied : 0);
}

export async function check(previous = {}, options = {}) {
  const { request = fetch, now = Date.now(), stopped = false, random } = options;
  if (stopped) return { ...previous, status: 'stopped' };
  if (previous.retryAt && Date.parse(previous.retryAt) > now) return previous;
  const checkedAt = new Date(now).toISOString();
  let retryAfter;
  let reason = 'network-error';
  try {
    const response = await request(faucet, { signal: AbortSignal.timeout(12000), redirect: 'error' });
    retryAfter = response.headers.get('retry-after');
    if (!response.ok) {
      reason = response.status === 429 ? 'rate-limited' : 'service-error';
      throw new Error(reason);
    }
    reason = 'invalid-response';
    const limits = parseLimits(await response.json(), now);
    return { checkedAt, status: limits.status, limits, failures: 0 };
  } catch (error) {
    if (error.message === 'invalid-network') reason = 'invalid-network';
    const failures = Math.min(100, (previous.failures ?? 0) + 1);
    const retryAt = new Date(Math.min(8.64e15, now + retryDelay(retryAfter, failures, now, random))).toISOString();
    return { checkedAt, status: reason, failures, retryAt };
  }
}
