import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { check, genesis, parseLimits, retryDelay, rpc } from '../src/faucet.mjs';
import { interpretClaim } from '../src/claim-result.mjs';
import { parseOffers } from '../src/offers.mjs';
import { formatRaw, pages, render } from '../web/app.mjs';

const now = Date.parse('2026-12-12T14:00:00Z');
const iso = new Date(now).toISOString();
const wallet = '5EZz2RNoCg2X9Wc1LxbniBCGTdnQYJVH7VmGUavZ33sXnLaB';
const tx = '0x' + 'a'.repeat(64);
function fixture() {
  return {
    network: 'testnet', asOf: iso, stale: false, signingHeld: false,
    claimService: { genesisHash: genesis, rpc, indexerReady: true },
    faucet: {
      status: 'open', funded: true, pendingGrants: 14,
      dailyCap: { remainingFlop: '12', nextFreeAt: null },
      agent: { queue: { waiting: 9, capacity: 12, accepting: true }, cooldownSeconds: 86400,
        grantFlop: 1, refillFlop: 10, minimumRefillSpendFlop: '0.425', claimPath: '/v1/testnet/agent-claims' }
    }
  };
}

test('live schema exposes sanitized queue and cooldown', () => {
  const result = parseLimits(fixture(), now);
  assert.equal(result.status, 'open');
  assert.deepEqual(result.queue, { waiting: 9, capacity: 12, accepting: true });
  assert.equal(result.cooldownSeconds, 86400);
  assert.equal(result.walletEligible, undefined);
});
test('full queue holds claims', () => {
  const body = fixture();
  body.faucet.agent.queue.waiting = 12;
  assert.equal(parseLimits(body, now).status, 'unavailable');
});
test('stale data cannot open the faucet', () => {
  assert.equal(parseLimits(fixture(), now + 300001).status, 'stale');
});
test('rejects wrong genesis and malformed grant records', () => {
  const body = fixture();
  body.faucet.pendingGrants = -1;
  assert.throws(() => parseLimits(body, now), /invalid-response/);
  body.claimService.genesisHash = tx;
  assert.throws(() => parseLimits(body, now), /invalid-network/);
});
test('honors Retry-After and skips the network while waiting', async () => {
  const request = async () => new Response(null, { status: 429, headers: { 'retry-after': '300' } });
  const result = await check({}, { request, now });
  assert.equal(result.status, 'rate-limited');
  assert.equal(Date.parse(result.retryAt), now + 300000);
  assert.equal(await check(result, { request: assert.fail, now }), result);
});
test('exponential backoff, jitter and absolute Retry-After', () => {
  assert.equal(retryDelay(null, 3, now, () => 0.5), 270000);
  assert.equal(retryDelay(new Date(now + 600000).toUTCString(), 3, now), 600000);
});
test('emergency stop makes no request', async () => {
  assert.equal((await check({}, { stopped: true, request: assert.fail })).status, 'stopped');
});
test('transport failures redact upstream details', async () => {
  const request = async () => { throw new Error('secret from upstream'); };
  const result = await check({}, { request, now });
  assert.equal(result.status, 'network-error');
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});
test('report binds address and reused nonce, with separate provider finality', () => {
  const body = { network: 'testnet', address: wallet, nonce: '12', tx_hash: tx, transfer: 'finalized', finalized: true };
  assert.equal(interpretClaim({ success: true, body }, wallet, '12', now).status, 'faucet-reported-finalized');
  const mismatch = interpretClaim({ success: true, body }, wallet, '13', now);
  assert.equal(mismatch.status, 'outcome-unknown');
  assert.equal(mismatch.nonce, '13');
  assert.equal(mismatch.txHash, undefined);
});
test('wallet-specific refusal honors eligibility date', () => {
  const body = { network: 'testnet', address: wallet, nonce: '12', code: 'RATE_LIMITED',
    next_eligible_at: new Date(now + 86400000).toISOString() };
  const result = interpretClaim({ success: false, body }, wallet, '12', now);
  assert.equal(result.status, 'rate-limited');
  assert.equal(Date.parse(result.retryAt), now + 86400000);
});
test('offer projection strips untrusted endpoint and preserves raw escrow', () => {
  const body = { data: [{ offer: { miner: wallet, modelHash: tx, precision: 2,
    minEscrow: '11950000000000000000', expiry: '123' },
    minerSignature: '0x' + 'c'.repeat(128), venue: 'http://localhost' }] };
  const [offer] = parseOffers(body);
  assert.equal(formatRaw(offer.minEscrow), '11.95');
  assert.equal(offer.venue, undefined);
});
test('all dashboard views render an empty snapshot without fabricated values', () => {
  const make = tag => ({ tag, children: [], append(...items) { this.children.push(...items); },
    replaceChildren() { this.children.length = 0; } });
  globalThis.document = { createElement: make };
  try {
    const target = make('section');
    for (const page of Object.keys(pages)) {
      render(page, undefined, target);
      assert.ok(target.children.length > 0, page);
    }
  } finally {
    delete globalThis.document;
  }
});
test('workflow pins actions and only deploys without signing secrets', async () => {
  for (const name of ['ci', 'monitor']) {
    const workflow = await readFile('.github/workflows/' + name + '.yml', 'utf8');
    for (const match of workflow.matchAll(/uses:\s*(\S+)/g)) assert.match(match[1], /@[a-f0-9]{40}$/);
    assert.doesNotMatch(workflow, /pull_request_target|secrets\.|npm run claim/);
  }
  const monitor = await readFile('.github/workflows/monitor.yml', 'utf8');
  assert.match(monitor, /MONITOR_ENABLED == 'true'/);
  assert.match(monitor, /FLOP_STOP != 'true'/);
  assert.match(monitor, /cancel-in-progress: false/);
});
