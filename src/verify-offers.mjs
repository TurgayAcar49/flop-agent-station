import { parseArgs } from 'node:util';
import { inspectOffers } from './offer-verification.mjs';
try {
  const { values } = parseArgs({ options: { miner: { type: 'string' }, 'model-hash': { type: 'string' },
    precision: { type: 'string' }, 'max-flop': { type: 'string' } } });
  if (process.env.FLOP_STOP === 'true') throw new Error('stopped');
  console.log(JSON.stringify(await inspectOffers({
    miner: values.miner, modelHash: values['model-hash'], precision: values.precision, maxFlop: values['max-flop']
  })));
} catch (error) {
  const status = ['stopped', 'invalid-input'].includes(error.message) ? error.message : 'offer-verification-unavailable';
  console.log(JSON.stringify({ status }));
  process.exitCode = 1;
}
