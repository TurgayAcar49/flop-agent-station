import { parseArgs } from 'node:util';
import { readFinalizedTransfer } from './transfer-proof.mjs';
import { recordClaimTransfer } from './claim-record.mjs';

try {
  const { values } = parseArgs({ options: {
    block: { type: 'string' }, tx: { type: 'string' },
    sender: { type: 'string' }, recipient: { type: 'string' }, 'raw-amount': { type: 'string' }, claim: { type: 'boolean' }
  } });
  if (process.env.FLOP_STOP === 'true') throw new Error('stopped');
  const input = {
    block: values.block,
    txHash: values.tx,
    sender: values.sender,
    recipient: values.recipient ?? process.env.FLOP_WALLET_ADDRESS,
    amount: values['raw-amount']
  };
  if (values.claim && (values.tx !== undefined || values.recipient !== undefined)) throw new Error('invalid-input');
  const result = values.claim
    ? await recordClaimTransfer(process.env.FLOP_WALLET_ADDRESS, input, readFinalizedTransfer)
    : await readFinalizedTransfer(input);
  console.log(JSON.stringify(result));
  if (result.status !== 'verified') process.exitCode = 1;
} catch (error) {
  const expected = ['stopped', 'invalid-input', 'invalid-network', 'rpc-timeout'];
  console.log(JSON.stringify({ status: expected.includes(error.message) ? error.message : 'verification-unavailable' }));
  process.exitCode = 1;
}
