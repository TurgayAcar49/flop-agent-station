import { addressPattern } from './network.mjs';

const explorer = 'https://testnet.flopscan.io';

export async function readIndexedSpend(address, request = fetch) {
  if (!addressPattern.test(address ?? '')) throw new Error('invalid-address');
  const url = new URL('/api/compute-channels', explorer);
  url.search = new URLSearchParams({ agent: address, limit: '20' });
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('explorer-unavailable');
  const body = await response.json();
  const total = body?.pagination?.total;
  if (!Array.isArray(body?.data) || !Number.isSafeInteger(total) || total < body.data.length ||
      body.data.length > 20 || (total > 0 && body.data.length === 0) ||
      body.data.some(row => row?.agent !== address)) throw new Error('unscoped-explorer-response');
  const settled = body.data.filter(row => row.status === 'settled' && row.observationHead === 'finalized').length;
  return { status: 'indexed', directChannels: total, scanned: body.data.length, finalizedSettledInSample: settled };
}
