import { inspectOffers } from './offer-verification.mjs';

const decimals = 18;
const amountPattern = /^(0|[1-9]\d{0,19})(\.\d{1,18})?$/;
const rawPattern = /^\d{1,40}$/;

function toRaw(value) {
  if (typeof value !== 'string' || !amountPattern.test(value)) throw new Error('invalid-budget');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(decimals, '0'));
}

function toFlop(raw) {
  const digits = raw.toString().padStart(decimals + 1, '0');
  return digits.slice(0, -decimals) + '.' + digits.slice(-decimals);
}

export async function planInference({ miner, modelHash, precision, budget, feeReserve, free }, inspect = inspectOffers) {
  const maximum = toRaw(budget);
  const reserved = toRaw(feeReserve);
  if (reserved <= 0n || reserved >= maximum) throw new Error('invalid-budget');
  if (typeof free !== 'string' || !rawPattern.test(free)) return { status: 'balance-unavailable' };
  if (maximum > BigInt(free)) return { status: 'balance-below-budget' };
  const escrowLimit = maximum - reserved;
  const verified = await inspect({ miner, modelHash, precision, maxFlop: toFlop(escrowLimit) });
  return { ...verified, escrowLimitRaw: escrowLimit.toString(), feeReserveRaw: reserved.toString(),
    feeReserveVerified: false };
}
