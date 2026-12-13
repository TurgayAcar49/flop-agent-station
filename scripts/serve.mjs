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
let offerReadInProgress = false;

async function localWalletPayload() {
  const address = process.env.FLOP_WALLET_ADDRESS;
  if (!address || process.env.FLOP_STOP === 'true') return '{}';
  if (Date.now() - walletUpdated >= 60_000) {
    walletRead ??= readBalance(address)
      .then(balance => ({ free: balance.free, checkedAt: new Date().toISOString() }))
      .catch(() => ({ status: 'unavailable' }))
      .then(balance => {
        walletSnapshot = balance;
        walletUpdated = Date.now();
      })
      .finally(() => { walletRead = undefined; });
    await walletRead;
  }
  const localClaim = await readClaimSummary(address).catch(() => ({ status: 'record-unavailable' }));
  return JSON.stringify({ localWallet: walletSnapshot, localClaim, walletExtension: 'subwallet' });
}

async function checkOffer(query) {
  if (process.env.FLOP_STOP === 'true') return { status: 'stopped' };
  if (offerReadInProgress) return { status: 'busy' };
  offerReadInProgress = true;
  try {
    const { inspectOffers } = await import('../src/offer-verification.mjs');
    return await inspectOffers({
      miner: query.get('miner'), modelHash: query.get('model'),
      precision: query.get('precision'), maxFlop: query.get('max')
    });
  } catch (error) {
    return { status: error.message === 'invalid-input' ? 'invalid-input' : 'offer-verification-unavailable' };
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
