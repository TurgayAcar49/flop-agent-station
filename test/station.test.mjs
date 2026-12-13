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

test('wallet balance requires the configured address and omits it from the response', async () => {
  const { readBalance } = await import('../src/wallet-balance.mjs');
  const verify = async () => {};
  const body = { address: wallet, free: '10000000000000000000', total: '10000000000000000000',
    reserved: '0', frozen: '0' };
  const cli = async args => {
    assert.deepEqual(args, ['balance', wallet]);
    return { success: true, body };
  };
  const balance = await readBalance(wallet, { verify, cli });
  assert.equal(formatRaw(balance.free), '10');
  assert.equal(balance.address, undefined);
  await assert.rejects(readBalance(wallet, { verify, cli: async () => ({
    success: true, body: { ...body, address: 'incorrect' }
  }) }), /invalid balance/);
});

test('overview renders the free balance from the local server without fabricating a fallback', () => {
  const make = tag => ({ tag, children: [], append(...items) { this.children.push(...items); },
    replaceChildren() { this.children.length = 0; } });
  globalThis.document = { createElement: make };
  try {
    const target = make('section');
    render('overview', { localWallet: { free: '10000000000000000000' } }, target);
    assert.equal(target.children[0].children[2].children[1].textContent, '10 FLOP');
    render('overview', { localWallet: { status: 'unavailable' } }, target);
    assert.equal(target.children[0].children[2].children[1].textContent, 'Unavailable');
  } finally {
    delete globalThis.document;
  }
});

test('a finalized transfer is tied to the successful extrinsic and exact participants and amount', async () => {
  const { findTransfer } = await import('../src/transfer-proof.mjs');
  const input = { txHash: tx, sender: 'sender-key', recipient: 'wallet-key', amount: '1000000000000000000' };
  const transfer = { index: 1, type: 'balances.Transfer', sender: input.sender,
    recipient: input.recipient, amount: input.amount };
  const success = { index: 1, type: 'system.ExtrinsicSuccess' };
  const block = { extrinsics: [genesis, tx], events: [transfer, success] };
  assert.equal(findTransfer(block, input), 'verified');
  assert.equal(findTransfer(block, { ...input, sender: 'wrong-sender' }), 'transfer-absent');
  assert.equal(findTransfer(block, { ...input, recipient: 'wrong-wallet' }), 'transfer-absent');
  assert.equal(findTransfer(block, { ...input, amount: '2' }), 'transfer-absent');
  assert.equal(findTransfer({ ...block, events: [{ ...transfer, index: 0 }, success] }, input), 'transfer-absent');
  assert.equal(findTransfer({ ...block, events: [transfer, { ...success, type: 'system.ExtrinsicFailed' }] }, input),
    'execution-unverified');
  assert.equal(findTransfer(block, { ...input, txHash: '0x' + 'f'.repeat(64) }), 'transaction-absent');
});

test('transfer verification rejects another genesis and blocks above the finalized head', async () => {
  const { verifyTransfer } = await import('../src/transfer-proof.mjs');
  await assert.rejects(verifyTransfer({ genesisHash: { toHex: () => tx } }, {}), /invalid-network/);
  const chain = {
    getFinalizedHead: async () => tx,
    getHeader: async () => ({ number: { toBigInt: () => 10n } })
  };
  const api = { genesisHash: { toHex: () => genesis }, rpc: { chain } };
  assert.deepEqual(await verifyTransfer(api, { block: '11' }), { status: 'not-finalized' });
});

test('SubWallet connection lists only SS58 accounts and requires extension availability', async () => {
  const { listSubWalletAccounts } = await import('../web/app.mjs');
  const provider = { 'subwallet-js': { async enable(name) {
    assert.equal(name, 'FLOP Agent Station');
    return { accounts: { get: async () => [
      { address: wallet }, { address: '0x' + 'd'.repeat(40) }, { address: wallet }, null
    ] } };
  } } };
  assert.deepEqual(await listSubWalletAccounts(provider), [wallet]);
  await assert.rejects(listSubWalletAccounts({}), /extension unavailable/);
});

test('claim transfer proof is persisted against the recorded hash and nonce', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const temp = await mkdtemp(join(tmpdir(), 'flop-claim-test-'));
  const moduleUrl = new URL('../src/claim-record.mjs', import.meta.url).href;
  const record = { address: wallet, nonce: '1', txHash: tx, retryAt: iso };
  const file = '.state/claim-' + wallet + '.json';
  try {
    await mkdir(join(temp, '.state'));
    await writeFile(join(temp, file), JSON.stringify(record));
    execFileSync(process.execPath, ['--input-type=module', '--eval', [
      "import assert from 'node:assert/strict';",
      "import { writeFile } from 'node:fs/promises';",
      'const { recordClaimTransfer, readClaimSummary } = await import(' + JSON.stringify(moduleUrl) + ');',
      'const claim = ' + JSON.stringify(record) + ';',
      "assert.equal((await readClaimSummary(claim.address)).status,'awaiting-transfer-verification');",
      "await recordClaimTransfer(claim.address, { block:'12' }, async input => {",
      "  assert.equal(input.txHash, claim.txHash); assert.equal(input.recipient, claim.address);",
      "  return { status:'verified', block:input.block, txHash:input.txHash };",
      "});",
      "assert.equal((await readClaimSummary(claim.address)).status,'reported-transfer-verified');",
      'await writeFile(' + JSON.stringify(file) + ', JSON.stringify({...claim, nonce:"2"}));',
      "assert.equal((await readClaimSummary(claim.address)).status,'awaiting-transfer-verification');"
    ].join('\n')], { cwd: temp, stdio: 'pipe' });
  } finally {
    const { unlink, rmdir } = await import('node:fs/promises');
    await unlink(join(temp, file)).catch(() => {});
    await unlink(join(temp, '.state', 'claim-transfer-' + wallet + '.json')).catch(() => {});
    await rmdir(join(temp, '.state'));
    await rmdir(temp);
  }
});

test('signed miner offer verification enforces exact escrow ceiling and expiry', async () => {
  const { inspectOffers, mailbox } = await import('../src/offer-verification.mjs');
  const input = { miner: wallet, modelHash: tx, precision: '2', maxFlop: '1.000000000000000001' };
  const body = { finalizedBlock: '13', finalizedHash: genesis, offers: [{
    offer: { miner: wallet, modelHash: tx, precision: 2, minEscrow: '1000000000000000001', expiry: '14' },
    minerSignature: '0x' + 'a'.repeat(128)
  }] };
  const read = async query => {
    assert.equal(query.indexerUrl, mailbox);
    return body;
  };
  assert.equal((await inspectOffers(input, read)).status, 'signed-offers-verified');
  await assert.rejects(inspectOffers({ ...input, maxFlop: '1' }, read), /invalid-offer-result/);
  body.offers[0].offer.expiry = '13';
  await assert.rejects(inspectOffers(input, read), /invalid-offer-result/);
  body.offers = [];
  assert.equal((await inspectOffers(input, read)).status, 'no-matching-offers');
});

test('faucet signature gate accepts direct and wrapped messages only for the configured wallet', async () => {
  const { verifyClaimSignature } = await import('../src/subwallet-claim.mjs');
  const { cryptoWaitReady, ed25519PairFromSeed, ed25519Sign, encodeAddress } = await import('@polkadot/util-crypto');
  await cryptoWaitReady();
  const pair = ed25519PairFromSeed(new Uint8Array(32).fill(7));
  const address = encodeAddress(pair.publicKey);
  const message = Buffer.from('fixture faucet message');
  const toHex = bytes => '0x' + Buffer.from(bytes).toString('hex');
  const raw = ed25519Sign(message, pair);
  const wrapped = ed25519Sign(Buffer.from('<Bytes>fixture faucet message</Bytes>'), pair);
  assert.equal(await verifyClaimSignature(message, address, toHex(raw)), true);
  assert.equal(await verifyClaimSignature(message, address, '0x00' + toHex(raw).slice(2)), true);
  assert.equal(await verifyClaimSignature(message, address, toHex(wrapped)), true);
  assert.equal(await verifyClaimSignature(Buffer.from('other message'), address, toHex(wrapped)), false);
  assert.equal(await verifyClaimSignature(message, wallet, toHex(raw)), false);
});

test('browser asks the configured extension account to sign and never submits after refusal', async () => {
  const { requestSubWalletClaim } = await import('../web/app.mjs');
  const calls = [];
  const request = async (action, payload) => {
    calls.push({ action, payload });
    if (action === 'prepare') return { status: 'ready', id: 'id', data: '0xab', address: wallet };
    return { status: 'transaction-reported' };
  };
  const signer = { signRaw: async input => {
    assert.deepEqual(input, { address: wallet, data: '0xab', type: 'bytes' });
    throw new Error('cancelled');
  } };
  const providers = { 'subwallet-js': { enable: async () => ({
    signer, accounts: { get: async () => [{ address: wallet }] }
  }) } };
  assert.equal(await requestSubWalletClaim(providers, request), 'signature-cancelled');
  assert.deepEqual(calls.map(call => call.action), ['prepare']);
  signer.signRaw = async () => ({ signature: '0xabc' });
  assert.equal(await requestSubWalletClaim(providers, request), 'transaction-reported');
  assert.deepEqual(calls.at(-1), { action: 'submit', payload: { id: 'id', signature: '0xabc' } });
});

test('SubWallet challenge is single use and incompatible signatures never submit', async () => {
  const { createSubWalletClaims } = await import('../src/subwallet-claim.mjs');
  const handle = createSubWalletClaims({ address: wallet, enabled: () => true,
    verifyNetwork: async () => {}, availability: async () => ({ status: 'open' }),
    previousClaim: async () => undefined, send: assert.fail, now: () => 500 });
  const challenge = await handle('prepare', {});
  assert.equal(challenge.status, 'ready');
  assert.match(Buffer.from(challenge.data.slice(2), 'hex').toString(), /^flop-faucet-agent\/v1\|/);
  assert.equal((await handle('submit', { id: challenge.id, signature: '0xac' })).status, 'signature-incompatible');
  assert.equal((await handle('submit', { id: challenge.id, signature: '0xac' })).status, 'challenge-expired');
});

test('official explorer empty wallet history is scoped, while global rows are rejected', async () => {
  const { readIndexedSpend } = await import('../src/indexed-spend.mjs');
  const request = async url => {
    assert.equal(url.origin, 'https://testnet.flopscan.io');
    assert.equal(url.searchParams.get('agent'), wallet);
    return Response.json({ data: [], pagination: { total: 0 } });
  };
  assert.equal((await readIndexedSpend(wallet, request)).directChannels, 0);
  await assert.rejects(readIndexedSpend(wallet, async () =>
    Response.json({ data: [{ agent: 'unrelated' }], pagination: { total: 1 } })), /unscoped/);
});

test('inference preview reserves fees with exact integer arithmetic and cannot exceed the balance', async () => {
  const { planInference } = await import('../src/inference-plan.mjs');
  const input = { budget: '1.000000000000000001', feeReserve: '0.5', free: '1000000000000000001' };
  const inspect = async options => {
    assert.equal(options.maxFlop, '0.500000000000000001');
    return { status: 'signed-offers-verified', offers: [{}] };
  };
  const plan = await planInference(input, inspect);
  assert.equal(plan.escrowLimitRaw, '500000000000000001');
  assert.equal(plan.feeReserveVerified, false);
  assert.equal((await planInference({ ...input, free: '1000000000000000000' }, assert.fail)).status,
    'balance-below-budget');
  await assert.rejects(planInference({ ...input, feeReserve: '0' }, assert.fail), /invalid-budget/);
});

test('gateway model catalog requires exact identities and drops ambiguous names', async () => {
  const { parseModelCatalog } = await import('../src/model-catalog.mjs');
  const identity = { model_hash: tx, precision: 2 };
  const valid = { id: 'qwen/qwen3', 'x-flop': identity };
  assert.deepEqual(parseModelCatalog({ data: [valid, valid, { id: 'missing' }] }),
    [{ id: valid.id, modelHash: tx, precision: 2 }]);
  assert.deepEqual(parseModelCatalog({ data: [valid, { ...valid, id: 'other/model' }] }), []);
});

test('finds the first finalized block where the draft nonce was consumed', async () => {
  const { locateNonceBlock } = await import('../src/verify-self-transfer.mjs');
  const nonceAt = async block => block < 123n ? 0n : 1n;
  assert.equal(await locateNonceBlock(100n, 140n, 0n, nonceAt), 123n);
  assert.equal(await locateNonceBlock(100n, 122n, 0n, nonceAt), undefined);
});

test('finalized transfer proof returns the fee for the matching extrinsic and payer', async () => {
  const { verifyTransfer } = await import('../src/transfer-proof.mjs');
  const account = '0x' + '1'.repeat(64);
  const addressCodec = { toHex: () => account };
  const number = value => ({ toString: () => String(value), toBigInt: () => BigInt(value) });
  const phase = index => ({ isApplyExtrinsic: true, asApplyExtrinsic: { toNumber: () => index } });
  const event = (index, section, method, data = []) => ({ phase: phase(index), event: { section, method, data } });
  const blockHash = { toHex: () => genesis };
  const events = [
    event(0, 'transactionPayment', 'TransactionFeePaid', [addressCodec, number(99)]),
    event(1, 'transactionPayment', 'TransactionFeePaid', [{ toHex: () => tx }, number(88)]),
    event(1, 'transactionPayment', 'TransactionFeePaid', [addressCodec, number(24)]),
    event(1, 'balances', 'Transfer', [addressCodec, addressCodec, number(100)]),
    event(1, 'system', 'ExtrinsicSuccess')
  ];
  const api = {
    genesisHash: blockHash,
    registry: { createType: () => addressCodec },
    rpc: { chain: {
      getFinalizedHead: async () => blockHash,
      getHeader: async () => ({ number: number(15) }),
      getBlockHash: async () => blockHash,
      getBlock: async () => ({ block: { header: { number: number(12) },
        extrinsics: [{ hash: blockHash }, { hash: { toHex: () => tx } }] } })
    } },
    at: async () => ({ query: { system: { events: async () => events } } })
  };
  const proof = await verifyTransfer(api, { block: '12', sender: wallet, recipient: wallet, amount: '100', txHash: tx });
  assert.equal(proof.status, 'verified');
  assert.equal(proof.actualFeeRaw, '24');
});

test('automatic starter stops for emergency, prior claim, unverified rules or nonzero balance', async () => {
  const { evaluateAutoStarter } = await import('../src/auto-starter.mjs');
  const ready = {
    previousClaim: async () => undefined,
    availability: async () => ({ status: 'open', limits: { starterRequiresZeroBalanceOrSpend: true, starterFlop: 1, starterRemainingFlop: '100' } }),
    balance: async () => ({ free: '0', reserved: '0' })
  };
  assert.equal(await evaluateAutoStarter(wallet, ready), 'starter-candidate');
  assert.equal(await evaluateAutoStarter(wallet, { stopped: true, previousClaim: assert.fail }), 'stopped');
  assert.equal(await evaluateAutoStarter(wallet, { ...ready, previousClaim: async () => ({}),
    availability: assert.fail }), 'existing-claim');
  assert.equal(await evaluateAutoStarter(wallet, { ...ready, availability: async () => ({ status: 'open' }),
    balance: assert.fail }), 'starter-policy-unverified');
  assert.equal(await evaluateAutoStarter(wallet, { ...ready, balance: async () => ({ free: '0', reserved: '1' }) }),
    'qualifying-spend-unverified');
  assert.equal(await evaluateAutoStarter(wallet, { ...ready, availability: async () => ({ status: 'open',
    limits: { starterRequiresZeroBalanceOrSpend: true, starterFlop: 1, starterRemainingFlop: '0' } }),
    balance: assert.fail }), 'starter-pool-unavailable');
});

test('faucet queue uses one signed POST and authenticates only the fixed read-only status route', async () => {
  const { submitQueuedClaim, readQueuedClaim, claimOrigin } = await import('../src/claim-queue.mjs');
  const receipt = '0x' + 'a'.repeat(32);
  const sign = async message => {
    assert.match(message.toString(), new RegExp(wallet + '\\|12$'));
    return 'signed-fixture';
  };
  const chainInfo = async () => ({ network: 'testnet', genesisHash: genesis, asyncClaims: true });
  const pending = await submitQueuedClaim({ address: wallet, nonce: '12', sign }, { chainInfo, now: () => now,
    request: async (url, options) => {
      assert.equal(url, claimOrigin + '/v1/testnet/agent-claims');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body), { address: wallet, nonce: '12', signature: 'signed-fixture', async: true });
      return Response.json({ success: false, status: 'pending', receipt }, { status: 202, headers: { 'retry-after': '300' } });
    }
  });
  assert.equal(pending.status, 'queued');
  assert.equal(pending.receipt, receipt);
  assert.equal(Date.parse(pending.retryAt), now + 300000);
  const current = await readQueuedClaim(receipt, { now: () => now, request: async (url, options) => {
    assert.equal(url, claimOrigin + '/v1/testnet/agent-claims/status');
    assert.equal(options.method, undefined);
    assert.equal(options.headers.Authorization, 'Bearer ' + receipt);
    assert.equal(options.redirect, 'error');
    return Response.json({ success: true, status: 'finalized', txHash: tx });
  } });
  assert.equal(current.status, 'faucet-reported-finalized');
  assert.equal(current.txHash, tx);
  assert.equal(current.receipt, undefined);
  const outage = await readQueuedClaim(receipt, { request: async () => new Response('', { status: 503 }) });
  assert.equal(outage.status, 'queued');
  assert.equal(outage.receipt, receipt);
  assert.equal((await submitQueuedClaim({ address: wallet, nonce: '12', sign }, {
    chainInfo: async () => ({ network: 'devnet' }), request: assert.fail
  })).status, 'sdk-refused-before-post');
});

test('automatic starter encrypted keystore authenticates only its configured account', async () => {
  const { Keyring } = await import('@polkadot/keyring');
  const { cryptoWaitReady, ed25519Verify, decodeAddress } = await import('@polkadot/util-crypto');
  const { withKeystoreSigner } = await import('../src/keystore-signer.mjs');
  await cryptoWaitReady();
  const pair = new Keyring({ type: 'ed25519', ss58Format: 42 }).addFromSeed(new Uint8Array(32).fill(3));
  const password = 'fixture test password';
  const json = pair.toJson(password);
  const message = Buffer.from('one Testnet faucet fixture');
  const signature = await withKeystoreSigner(json, pair.address, password, sign => sign(message));
  assert.ok(ed25519Verify(message, Buffer.from(signature.slice(2), 'hex'), decodeAddress(pair.address)));
  await assert.rejects(withKeystoreSigner(json, wallet, password, assert.fail), /wallet-mismatch/);
  await assert.rejects(withKeystoreSigner(pair.toJson(), pair.address, password, assert.fail), /encrypted-keystore-required/);
  await assert.rejects(withKeystoreSigner(json, pair.address, 'wrong', assert.fail));
});

test('private starter workflow is limited to opt-in private default branches and a dedicated runner', async () => {
  const { inside } = await import('../scripts/private-starter-runner.mjs');
  const { resolve } = await import('node:path');
  assert.ok(inside(resolve('automation', 'state'), resolve('automation')));
  assert.equal(inside(resolve('automation-other'), resolve('automation')), false);
  const workflow = await readFile('.github/workflows/private-starter.yml', 'utf8');
  assert.match(workflow, /github\.event\.repository\.private == true/);
  assert.match(workflow, /github\.ref_name == github\.event\.repository\.default_branch/);
  assert.match(workflow, /vars\.FLOP_PRIVATE_STARTER_ENABLED == 'true'/);
  assert.match(workflow, /vars\.FLOP_STOP == 'false'/);
  assert.match(workflow, /runs-on: \[self-hosted, linux, flop-testnet\]/);
  assert.doesNotMatch(workflow, /pull_request|upload-artifact|actions\/cache|secrets\./);
});

test('private runner rejects public jobs and honors the persistent emergency stop', {
  skip: process.platform !== 'linux'
}, async () => {
  const { mkdtemp, mkdir, rmdir, unlink, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { spawnSync } = await import('node:child_process');
  const fixture = await mkdtemp(join(tmpdir(), 'flop-private-runner-'));
  const workspace = join(fixture, 'workspace');
  const state = join(fixture, 'private-state');
  const event = join(fixture, 'event.json');
  const settings = join(state, '.env');
  const script = fileURLToPath(new URL('../scripts/private-starter-runner.mjs', import.meta.url));
  try {
    await mkdir(workspace);
    await mkdir(state, { mode: 0o700 });
    await writeFile(settings, 'FLOP_STOP=true\nFLOP_ENABLE_AUTO_STARTER=true\nFLOP_ENABLE_LOCAL_CLAIM=true\n', { mode: 0o600 });
    const env = { GITHUB_ACTIONS: 'true', CI: 'true', RUNNER_ENVIRONMENT: 'self-hosted',
      FLOP_PRIVATE_STARTER_JOB: 'true', FLOP_AUTOMATION_DIR: state, GITHUB_WORKSPACE: workspace,
      GITHUB_EVENT_PATH: event, GITHUB_REF_NAME: 'main', GITHUB_EVENT_NAME: 'schedule' };
    const run = () => spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
    await writeFile(event, JSON.stringify({ repository: { private: false, default_branch: 'main' } }));
    const publicRun = run();
    assert.equal(publicRun.status, 1, publicRun.stderr);
    assert.equal(JSON.parse(publicRun.stdout).status, 'runner-blocked');
    await writeFile(event, JSON.stringify({ repository: { private: true, default_branch: 'main' } }));
    const privateRun = run();
    assert.equal(privateRun.status, 0, privateRun.stderr);
    assert.equal(JSON.parse(privateRun.stdout).status, 'disabled');
  } finally {
    await unlink(settings).catch(() => {});
    await unlink(event).catch(() => {});
    await rmdir(state).catch(() => {});
    await rmdir(workspace).catch(() => {});
    await rmdir(fixture);
  }
});

test('automatic starter persists one claim across processes and only reads status on the next cycle', async () => {
  const { Keyring } = await import('@polkadot/keyring');
  const { cryptoWaitReady } = await import('@polkadot/util-crypto');
  const { mkdtemp, readFile, rmdir, unlink, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  await cryptoWaitReady();
  const pair = new Keyring({ type: 'ed25519', ss58Format: 42 }).addFromSeed(new Uint8Array(32).fill(8));
  const dir = await mkdtemp(join(tmpdir(), 'flop-auto-cycle-'));
  const password = 'test-only keystore password';
  const key = join(dir, 'test-key.json');
  const claimPath = join(dir, '.state', 'claim-' + pair.address + '.json');
  const receipt = '0x' + '1'.repeat(32);
  const stamp = new Date(now).toISOString();
  const starterModule = new URL('../src/run-auto-starter.mjs', import.meta.url).href;
  const recordModule = new URL('../src/claim-record.mjs', import.meta.url).href;
  const run = statements => {
    const code = [
      "import assert from 'node:assert/strict';",
      'const { runAutomaticStarter } = await import(' + JSON.stringify(starterModule) + ');',
      'const { readClaim, reconcileQueuedClaim } = await import(' + JSON.stringify(recordModule) + ');',
      'const input = ' + JSON.stringify({ address: pair.address, key, password, cycle: true }) + ';',
      'const receipt = ' + JSON.stringify(receipt) + ';',
      ...statements
    ].join('\n');
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', code],
      { cwd: dir, encoding: 'utf8', timeout: 20000 });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, new RegExp(receipt));
  };
  try {
    await writeFile(key, JSON.stringify(pair.toJson(password)));
    run([
      'const result = await runAutomaticStarter(input, { now: () => ' + now + ',',
      "  evaluate: async () => 'starter-candidate',",
      '  submit: async ({ nonce, sign }) => {',
      "    const recorded = await readClaim(input.address); assert.equal(recorded.status, 'outcome-unknown');",
      '    assert.equal(recorded.nonce, nonce);',
      "    assert.throws(() => sign(Buffer.from('wrong message')), /claim message changed/);",
      "    return { status: 'queued', receipt, retryAt: " + JSON.stringify(stamp) + ' };',
      '  }',
      '});',
      "assert.equal(result.status, 'queued'); assert.equal(result.receipt, undefined);"
    ]);
    assert.equal(JSON.parse(await readFile(claimPath, 'utf8')).receipt, receipt);
    run([
      'const result = await runAutomaticStarter(input, { evaluate: assert.fail, submit: assert.fail,',
      '  reconcile: address => reconcileQueuedClaim(address, { now: () => ' + now + ',',
      '    poll: async bearer => { assert.equal(bearer, receipt);',
      "      return { status: 'faucet-reported-finalized', txHash: " + JSON.stringify(tx) +
        ', retryAt: ' + JSON.stringify(stamp) + ' };',
      '    }',
      '  })',
      '});',
      "assert.equal(result.status, 'faucet-reported-finalized'); assert.equal(result.receipt, undefined);"
    ]);
    const finalized = JSON.parse(await readFile(claimPath, 'utf8'));
    assert.equal(finalized.nonce, String(now));
    assert.equal(finalized.txHash, tx);
    assert.equal(finalized.receipt, undefined);
  } finally {
    await unlink(key).catch(() => {});
    await unlink(claimPath).catch(() => {});
    await rmdir(join(dir, '.state')).catch(() => {});
    await rmdir(dir);
  }
});
