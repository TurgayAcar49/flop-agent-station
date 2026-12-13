import { readFile } from 'node:fs/promises';
import { genesis } from './faucet.mjs';
import { withTestnetApi } from './testnet-api.mjs';
import { verifyTransfer } from './transfer-proof.mjs';

export async function locateNonceBlock(start, head, nonce, nonceAt) {
  if (start > head || await nonceAt(head) <= nonce) return undefined;
  let low = start;
  let high = head;
  while (low < high) {
    const mid = (low + high) / 2n;
    if (await nonceAt(mid) > nonce) high = mid;
    else low = mid + 1n;
  }
  return low;
}

async function verifyDraft(api, draft) {
  const { sender, recipient, amountRaw, callHex, finalizedBlock, nextNonce } = draft;
  const accountKey = api.registry.createType('AccountId', sender).toHex();
  const head = await api.rpc.chain.getFinalizedHead();
  const header = await api.rpc.chain.getHeader(head);
  const nonce = BigInt(nextNonce);
  const block = await locateNonceBlock(BigInt(finalizedBlock) + 1n, header.number.toBigInt(), nonce, async height => {
    const hash = await api.rpc.chain.getBlockHash(height);
    const state = await api.at(hash);
    return (await state.query.system.account(sender)).nonce.toBigInt();
  });
  if (block === undefined) return { status: 'nonce-not-finalized' };
  const hash = await api.rpc.chain.getBlockHash(block);
  const signedBlock = await api.rpc.chain.getBlock(hash);
  const match = signedBlock.block.extrinsics.find(tx => tx.isSigned && tx.nonce.toBigInt() === nonce &&
    api.registry.createType('AccountId', tx.signer.toString()).toHex() === accountKey && tx.method.toHex() === callHex);
  if (!match) return { status: 'draft-call-not-found', block: block.toString() };
  return verifyTransfer(api, { block: block.toString(), txHash: match.hash.toHex(), sender, recipient, amount: amountRaw });
}

if (process.argv.includes('--approved')) {
  const draft = JSON.parse(await readFile('.state/self-transfer-draft.json', 'utf8'));
  if (draft.genesis !== genesis || draft.status !== 'unsigned' || draft.sender !== draft.recipient) {
    throw new Error('invalid-self-transfer-draft');
  }
  console.log(JSON.stringify(await withTestnetApi(api => verifyDraft(api, draft))));
}
