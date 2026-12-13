const catalogUrl = 'https://gateway.testnet.flop.network/v1/models';

export function parseModelCatalog(body) {
  if (!Array.isArray(body?.data) || body.data.length > 200) throw new Error('invalid-model-catalog');
  const models = new Map();
  for (const entry of body.data) {
    const id = entry?.id;
    const details = entry?.['x-flop'];
    const modelHash = details?.model_hash;
    const precision = details?.precision;
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._/-]{0,119}$/i.test(id) ||
        typeof modelHash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(modelHash) ||
        !Number.isInteger(precision) || precision < 0 || precision > 5) continue;
    const key = modelHash.toLowerCase() + '/' + precision;
    const existing = models.get(key);
    if (existing === undefined) models.set(key, { id, modelHash: modelHash.toLowerCase(), precision });
    else if (existing?.id !== id) models.set(key, null);
  }
  return [...models.values()].filter(Boolean);
}

export async function readModelCatalog() {
  try {
    const response = await fetch(catalogUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('catalog-unavailable');
    return { status: 'listed', models: parseModelCatalog(await response.json()) };
  } catch {
    return { status: 'unavailable' };
  }
}
