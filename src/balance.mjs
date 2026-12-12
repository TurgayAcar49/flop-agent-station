import { addressPattern, runCli, validateNetwork } from './network.mjs';

try {
  const address = process.env.FLOP_WALLET_ADDRESS;
  if (process.env.FLOP_STOP === 'true' || !addressPattern.test(address ?? '')) {
    throw new Error('disabled or missing address');
  }
  await validateNetwork();
  const result = await runCli(['balance', address]);
  const balance = result.body;
  if (!result.success || balance?.address !== address ||
      ![balance.free, balance.reserved, balance.total, balance.frozen]
        .every(value => typeof value === 'string' && /^\d{1,40}$/.test(value))) {
    throw new Error('invalid balance');
  }
  const { free, reserved, total, frozen } = balance;
  console.log(JSON.stringify({ source: 'testnet-rpc', decimals: 18, free, reserved, total, frozen }));
} catch {
  console.log(JSON.stringify({ status: 'balance-unavailable' }));
  process.exitCode = 1;
}
