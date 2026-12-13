import { listDirectSessionOffers } from '@flop-labs/sdk';
import { addressPattern } from './network.mjs';
import { withTestnetApi } from './testnet-api.mjs';

export const mailbox = 'https://mailbox.testnet.flop.network';
const hash = /^0x[0-9a-f]{64}$/i;
const raw = /^\d{1,39}$/;

async function readSignedOffers(query) {
  const result = await withTestnetApi(api => listDirectSessionOffers({ ...query, api }));
  return {
    finalizedBlock: String(result.finalizedBlock),
    finalizedHash: result.finalizedHash,
    offers: result.offers.map(({ offer, minerSignature }) => ({
      offer: { ...offer, modelHash: '0x' + Buffer.from(offer.modelHash).toString('hex'),
        minEscrow: String(offer.minEscrow), expiry: String(offer.expiry) },
      minerSignature: '0x' + Buffer.from(minerSignature).toString('hex')
    }))
  };
}

export async function inspectOffers(input, read = readSignedOffers) {
  const { miner, modelHash, precision, maxFlop } = input;
  if (!addressPattern.test(miner ?? '') || !hash.test(modelHash ?? '') ||
      !/^[0-5]$/.test(precision ?? '') || !/^(0|[1-9]\d{0,19})(\.\d{1,18})?$/.test(maxFlop ?? '')) {
    throw new Error('invalid-input');
  }
  const [integer, fraction = ''] = maxFlop.split('.');
  const maxRaw = BigInt(integer + fraction.padEnd(18, '0'));
  if (maxRaw <= 0n) throw new Error('invalid-input');
  const body = await read({ indexerUrl: mailbox, miner, modelHash: Buffer.from(modelHash.slice(2), 'hex'),
    precision: Number(precision), maxFlop: maxRaw });
  if (!Array.isArray(body?.offers) || body.offers.length > 100 ||
      !raw.test(body?.finalizedBlock ?? '') || !hash.test(body.finalizedHash ?? '')) {
    throw new Error('offer-verification-unavailable');
  }
  const offers = body.offers.map(({ offer, minerSignature }) => {
    if (offer?.miner !== miner || offer.modelHash?.toLowerCase() !== modelHash.toLowerCase() ||
        offer.precision !== Number(precision) || typeof offer.minEscrow !== 'string' ||
        !raw.test(offer.minEscrow) || BigInt(offer.minEscrow) > maxRaw ||
        typeof offer.expiry !== 'string' || !raw.test(offer.expiry) ||
        BigInt(offer.expiry) <= BigInt(body.finalizedBlock) ||
        !/^0x[0-9a-f]{128}$/i.test(minerSignature ?? '')) throw new Error('invalid-offer-result');
    return { miner: offer.miner, modelHash: offer.modelHash, precision: offer.precision,
      minEscrow: offer.minEscrow, expiry: offer.expiry };
  });
  return { status: offers.length ? 'signed-offers-verified' : 'no-matching-offers',
    finalizedBlock: body.finalizedBlock, finalizedBlockHash: body.finalizedHash, offers };
}
