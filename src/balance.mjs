import { readBalance } from './wallet-balance.mjs';

try {
  if (process.env.FLOP_STOP === 'true') throw new Error('stopped');
  console.log(JSON.stringify(await readBalance(process.env.FLOP_WALLET_ADDRESS)));
} catch {
  console.log(JSON.stringify({ status: 'balance-unavailable' }));
  process.exitCode = 1;
}
