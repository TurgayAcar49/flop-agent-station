import { addressPattern } from './network.mjs';
import { readBalance } from './wallet-balance.mjs';
import { readClaim } from './claim-record.mjs';
import { check } from './faucet.mjs';

export async function evaluateAutoStarter(address, options = {}) {
  const { stopped = false, previousClaim = readClaim, availability = check, balance = readBalance } = options;
  if (stopped) return 'stopped';
  if (!addressPattern.test(address ?? '')) return 'wallet-not-configured';
  if (await previousClaim(address)) return 'existing-claim';
  const snapshot = await availability();
  if (snapshot.status !== 'open') return snapshot.status;
  if (snapshot.limits?.starterRequiresZeroBalanceOrSpend !== true ||
      !Number.isSafeInteger(snapshot.limits.starterFlop) || snapshot.limits.starterFlop <= 0) return 'starter-policy-unverified';
  const starterRemaining = snapshot.limits.starterRemainingFlop;
  if (typeof starterRemaining !== 'string' || !/^\d{1,30}(\.\d{1,18})?$/.test(starterRemaining)) {
    return 'starter-capacity-unverified';
  }
  if (Number(starterRemaining) < snapshot.limits.starterFlop) return 'starter-pool-unavailable';
  const { free, reserved } = await balance(address);
  if (![free, reserved].every(raw => typeof raw === 'string' && /^\d{1,40}$/.test(raw))) {
    return 'wallet-balance-unverified';
  }
  if (BigInt(free) + BigInt(reserved) > 0n) return 'qualifying-spend-unverified';
  return 'starter-candidate';
}
