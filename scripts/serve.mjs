import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readBalance } from '../src/wallet-balance.mjs';
import { readClaimSummary } from '../src/claim-record.mjs';

const routes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/snapshot.json', ['snapshot.json', 'application/json']],
  ['/local-wallet.json', [null, 'application/json']]
]);
const port = 4173;
const host = '127.0.0.1:' + port;
let walletRead;
let walletSnapshot;
let walletUpdated = 0;
let spendRead;
let offerReadInProgress = false;
const claimEnabled = () => process.env.FLOP_STOP !== 'true' && !process.env.CI &&
  process.env.FLOP_ENABLE_SUBWALLET_CLAIM === 'true';
let claimHandler;

async function handleClaimRequest(req, res) {
  if (req.method !== 'POST' || req.headers.origin !== 'http://' + host ||
      req.headers['sec-fetch-site'] !== 'same-origin' || req.headers['content-type'] !== 'application/json') {
    return res.writeHead(403).end();
  }
  if (!claimEnabled()) return res.writeHead(403).end();
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 1024) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const { createSubWalletClaims } = await import('../src/subwallet-claim.mjs');
    claimHandler ??= createSubWalletClaims({ address: process.env.FLOP_WALLET_ADDRESS, enabled: claimEnabled });
    const action = req.url === '/subwallet/prepare' ? 'prepare' : 'submit';
    const result = await claimHandler(action, payload);
    console.log(JSON.stringify({ event: 'subwallet-claim', action, status: result.status, at: new Date().toISOString() }));
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(result));
  } catch {
    console.log(JSON.stringify({ event: 'subwallet-claim', status: 'claim-service-unavailable', at: new Date().toISOString() }));
    return res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ status: 'claim-service-unavailable' }));
  }
}

async function localWalletPayload() {
  const address = process.env.FLOP_WALLET_ADDRESS;
  if (!address || process.env.FLOP_STOP === 'true') return '{}';
  if (Date.now() - walletUpdated >= 60_000) {
    walletRead ??= readBalance(address)
      .then(balance => ({ free: balance.free, reserved: balance.reserved, checkedAt: new Date().toISOString() }))
      .catch(() => ({ status: 'unavailable' }))
      .then(balance => {
        walletSnapshot = balance;
        walletUpdated = Date.now();
      })
      .finally(() => { walletRead = undefined; });
    await walletRead;
  }
  spendRead ??= import('../src/indexed-spend.mjs')
    .then(({ readIndexedSpend }) => readIndexedSpend(address))
    .catch(() => ({ status: 'unavailable' }))
    .then(result => {
      setTimeout(() => { spendRead = undefined; }, 60000).unref();
      return result;
    });
  const [localClaim, indexedSpend] = await Promise.all([
    readClaimSummary(address).catch(() => ({ status: 'record-unavailable' })), spendRead
  ]);
  return JSON.stringify({ localWallet: walletSnapshot, localClaim, indexedSpend, walletExtension: 'subwallet', subWalletClaim: claimEnabled() });
}

async function checkOffer(query) {
  if (process.env.FLOP_STOP === 'true') return { status: 'stopped' };
  if (offerReadInProgress) return { status: 'busy' };
  offerReadInProgress = true;
  try {
    const { inspectOffers } = await import('../src/offer-verification.mjs');
    if (query.has('fees')) {
      const address = process.env.FLOP_WALLET_ADDRESS;
      const { planInference } = await import('../src/inference-plan.mjs');
      const balance = address ? await readBalance(address).catch(() => undefined) : undefined;
      return await planInference({
        miner: query.get('miner'), modelHash: query.get('model'), precision: query.get('precision'),
        budget: query.get('max'), feeReserve: query.get('fees'), free: balance?.free
      }, inspectOffers);
    }
    return await inspectOffers({
      miner: query.get('miner'), modelHash: query.get('model'),
      precision: query.get('precision'), maxFlop: query.get('max')
    });
  } catch (error) {
    return { status: ['invalid-input', 'invalid-budget'].includes(error.message) ? error.message : 'offer-verification-unavailable' };
  } finally {
    offerReadInProgress = false;
  }
}

createServer(async (req, res) => {
  const offerRequest = req.url.startsWith('/verify-offer.json?') && req.url.length <= 300;
  const route = offerRequest ? [null, 'application/json'] : routes.get(req.url);
  const walletRequest = req.url === '/local-wallet.json';
  const site = req.headers['sec-fetch-site'];
  const origin = req.headers.origin;
  const externalLocalRequest = (walletRequest || offerRequest) && (
    (site && site !== 'same-origin' && site !== 'none') ||
    (origin && origin !== 'http://' + host)
  );
  if (req.headers.host !== host || externalLocalRequest) {
    return res.writeHead(403).end();
  }
  if (req.url === '/subwallet/prepare' || req.url === '/subwallet/submit') {
    return handleClaimRequest(req, res);
  }
  if (!route || req.method !== 'GET') return res.writeHead(404).end();
  try {
    const body = offerRequest ? JSON.stringify(await checkOffer(new URLSearchParams(req.url.split('?')[1]))) :
      walletRequest ? await localWalletPayload() :
      await readFile(new URL('../dist/' + route[0], import.meta.url));
    res.writeHead(200, {
      'Content-Type': route[1] + '; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store'
    }).end(body);
  } catch {
    res.writeHead(503).end('Run npm run build before starting the dashboard.');
  }
}).listen(port, '127.0.0.1', () => console.log('http://' + host));
