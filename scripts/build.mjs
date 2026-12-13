import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { readOffers } from '../src/offers.mjs';
import { readModelCatalog } from '../src/model-catalog.mjs';
await mkdir('dist', { recursive: true });
await cp('web', 'dist', { recursive: true });
let faucet = { status: 'not-checked' };
try {
  faucet = JSON.parse(await readFile('.state/snapshot.json', 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const live = process.argv.includes('--live') && faucet.status !== 'stopped';
const readPublic = async reader => live ? reader() : { status: 'not-checked' };
const [miners, catalog] = await Promise.all([readPublic(readOffers), readPublic(readModelCatalog)]);
await writeFile('dist/snapshot.json', JSON.stringify({ faucet, miners, catalog }));
