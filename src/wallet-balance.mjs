import { addressPattern, runCli, validateNetwork } from './network.mjs';

export async function readBalance(address, { verify = validateNetwork, cli = runCli } = {}) {
  if (!addressPattern.test(address ?? '')) throw new Error('invalid wallet address');
  await verify();
  const result = await cli(['balance', address]);
  const balance = result.body;
  if (!result.success || balance?.address !== address ||
      ![balance.free, balance.reserved, balance.total, balance.frozen]
        .every(value => typeof value === 'string' && /^\d{1,40}$/.test(value))) {
    throw new Error('invalid balance');
  }
  const { free, reserved, total, frozen } = balance;
  return { source: 'testnet-rpc', decimals: 18, free, reserved, total, frozen };
}
