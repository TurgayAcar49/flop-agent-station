import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { readOffers } from '../src/offers.mjs';
await mkdir('dist', { recursive: true });
await cp('web', 'dist', { recursive: true });
let faucet = { status: 'not-checked' };
try {
  faucet = JSON.parse(await readFile('.state/snapshot.json', 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const miners = process.argv.includes('--live') && faucet.status !== 'stopped'
  ? await readOffers() : { status: 'not-checked' };
await writeFile('dist/snapshot.json', JSON.stringify({ faucet, miners }));
