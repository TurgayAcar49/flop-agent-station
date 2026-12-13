const offersUrl = 'https://mailbox.testnet.flop.network/api/session-offers?limit=20';
const hash = /^0x[0-9a-f]{64}$/i;
const address = /^[1-9A-HJ-NP-Za-km-z]{47,50}$/;
const rawAmount = /^\d{1,40}$/;

export function parseOffers(body) {
  if (!Array.isArray(body?.data) || body.data.length > 20) throw new Error('invalid-offers');
  return body.data.flatMap(row => {
    const { offer } = row ?? {};
    if (!offer || !address.test(offer.miner) || !hash.test(offer.modelHash) ||
        !Number.isInteger(offer.precision) || offer.precision < 0 || offer.precision > 5 ||
        typeof offer.minEscrow !== 'string' || !rawAmount.test(offer.minEscrow) ||
        typeof offer.expiry !== 'string' || !rawAmount.test(offer.expiry) ||
        !/^0x[0-9a-f]{128}$/i.test(row.minerSignature)) return [];
    const { miner, modelHash, precision, minEscrow, expiry } = offer;
    return [{ miner, modelHash, precision, minEscrow, expiry,
      directoryVenueVerified: row.venueVerified === true && row.venue != null }];
  });
}

export async function readOffers() {
  try {
    const response = await fetch(offersUrl, { signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!response.ok) return { status: 'unavailable' };
    return { status: 'listed', checkedAt: new Date().toISOString(), offers: parseOffers(await response.json()) };
  } catch {
    return { status: 'unavailable' };
  }
}
