import { ApiPromise, WsProvider } from '@polkadot/api';
import { genesis, rpc } from './faucet.mjs';

export async function withTestnetApi(read) {
  const provider = new WsProvider(rpc, 1000, {}, 12000);
  let timer;
  const operation = (async () => {
    const api = await ApiPromise.create({ provider, throwOnConnect: true, noInitWarn: true });
    if (api.genesisHash.toHex() !== genesis) throw new Error('invalid-network');
    return read(api);
  })();
  try {
    return await Promise.race([operation, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('rpc-timeout')), 25000);
    })]);
  } finally {
    clearTimeout(timer);
    await provider.disconnect();
  }
}
