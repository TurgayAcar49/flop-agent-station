import { withTestnetApi } from './testnet-api.mjs';
import { genesis } from './faucet.mjs';
import { addressPattern } from './network.mjs';

const hashPattern = /^0x[0-9a-f]{64}$/i;

export function findTransfer({ extrinsics, events }, { txHash, recipient, sender, amount }) {
  const index = extrinsics.findIndex(extrinsic => extrinsic.toLowerCase() === txHash.toLowerCase());
  if (index < 0) return 'transaction-absent';
  const applied = events.filter(event => event.index === index);
  if (!applied.some(event => event.type === 'system.ExtrinsicSuccess') ||
      applied.some(event => event.type === 'system.ExtrinsicFailed')) return 'execution-unverified';
  const matched = applied.some(event => event.type === 'balances.Transfer' &&
    event.sender === sender && event.recipient === recipient && event.amount === amount);
  return matched ? 'verified' : 'transfer-absent';
}

function summarizeEvent({ phase, event }) {
  if (!phase.isApplyExtrinsic) return { index: -1 };
  const index = phase.asApplyExtrinsic.toNumber();
  const type = event.section + '.' + event.method;
  if (type === 'transactionPayment.TransactionFeePaid') {
    const [payer, actualFee] = event.data;
    return { index, type, payer: payer.toHex(), actualFee: actualFee.toString() };
  }
  if (type !== 'balances.Transfer') return { index, type };
  const [sender, recipient, amount] = event.data;
  return { index, type, sender: sender.toHex(), recipient: recipient.toHex(), amount: amount.toString() };
}

export async function verifyTransfer(api, input) {
  if (api.genesisHash.toHex() !== genesis) throw new Error('invalid-network');
  const { block, txHash, sender, recipient, amount } = input;
  const finalizedHash = await api.rpc.chain.getFinalizedHead();
  const finalized = await api.rpc.chain.getHeader(finalizedHash);
  if (BigInt(block) > finalized.number.toBigInt()) return { status: 'not-finalized' };
  const blockHash = await api.rpc.chain.getBlockHash(block);
  const [signedBlock, historical] = await Promise.all([
    api.rpc.chain.getBlock(blockHash), api.at(blockHash)
  ]);
  if (signedBlock.block.header.number.toString() !== block) throw new Error('invalid-block');
  const events = await historical.query.system.events();
  const key = address => api.registry.createType('AccountId', address).toHex();
  const extrinsics = signedBlock.block.extrinsics.map(extrinsic => extrinsic.hash.toHex());
  const evidence = events.map(summarizeEvent);
  const status = findTransfer({
    extrinsics,
    events: evidence
  }, { txHash, amount, sender: key(sender), recipient: key(recipient) });
  const index = extrinsics.findIndex(extrinsic => extrinsic.toLowerCase() === txHash.toLowerCase());
  const fee = evidence.find(event => event.index === index && event.type === 'transactionPayment.TransactionFeePaid' &&
    event.payer === key(sender));
  return { status, block, blockHash: blockHash.toHex(), txHash, actualFeeRaw: fee?.actualFee };
}

export async function readFinalizedTransfer(input) {
  if (!input.recipient || !addressPattern.test(input.recipient) ||
      !input.sender || !addressPattern.test(input.sender) ||
      !input.txHash || !hashPattern.test(input.txHash) ||
      !/^(0|[1-9]\d{0,9})$/.test(input.block ?? '') ||
      !/^[1-9]\d{0,38}$/.test(input.amount ?? '')) throw new Error('invalid-input');

  return withTestnetApi(api => verifyTransfer(api, input));
}
