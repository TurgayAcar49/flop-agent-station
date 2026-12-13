import { Keyring } from '@polkadot/keyring';
import { cryptoWaitReady } from '@polkadot/util-crypto';

export async function withKeystoreSigner(json, address, password, run) {
  const { content, type } = json?.encoding ?? {};
  if (!password || !Array.isArray(content) || !['ed25519', 'sr25519'].includes(content[1]) ||
      !Array.isArray(type) || !type.includes('scrypt') || !type.includes('xsalsa20-poly1305')) {
    throw new Error('encrypted-keystore-required');
  }
  await cryptoWaitReady();
  const keyring = new Keyring({ ss58Format: 42 });
  const pair = keyring.addFromJson(json);
  if (pair.address !== address) throw new Error('keystore-wallet-mismatch');
  try {
    pair.decodePkcs8(password);
    return await run(message => '0x' + Buffer.from(pair.sign(message)).toString('hex'));
  } finally {
    pair.lock();
  }
}
