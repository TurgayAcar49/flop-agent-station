import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { genesis, rpc } from './faucet.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../node_modules/@flop-labs/cli/dist/cli.js', import.meta.url));
export const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{47,50}$/;

function rpcGenesis() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(rpc);
    const timeout = setTimeout(() => finish(), 10000);
    const finish = value => {
      clearTimeout(timeout);
      socket.close();
      if (value === genesis) resolve(value);
      else reject(new Error('rpc-genesis-unverified'));
    };
    socket.addEventListener('open', () => socket.send(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'chain_getBlockHash', params: [0]
    })), { once: true });
    socket.addEventListener('message', event => {
      try {
        const result = JSON.parse(event.data);
        finish(result.id === 1 ? result.result : undefined);
      } catch {
        finish();
      }
    }, { once: true });
    socket.addEventListener('error', () => finish(), { once: true });
  });
}

export async function validateNetwork() {
  const response = await fetch('https://faucet.flop.network/chain', {
    signal: AbortSignal.timeout(10000), redirect: 'error'
  });
  if (!response.ok) throw new Error('faucet-identity-unavailable');
  const info = await response.json();
  if (info?.network !== 'testnet' || info.genesisHash !== genesis ||
      info.rpc !== rpc || info.agentClaims?.path !== '/v1/testnet/agent-claims') {
    throw new Error('faucet-identity-mismatch');
  }
  await rpcGenesis();
}

export async function runCli(args, password) {
  const env = {};
  for (const key of ['PATH', 'SystemRoot', 'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'TEMP', 'TMP']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (password) env.FLOP_KEY_PASSWORD = password;
  try {
    const { stdout } = await exec(process.execPath, [cli, '--offline', '--network', 'testnet',
      '--rpc', rpc, '--json', ...args], { env, timeout: 45000, windowsHide: true, maxBuffer: 262144 });
    return { success: true, body: JSON.parse(stdout) };
  } catch (error) {
    try {
      return { success: false, body: JSON.parse(error.stderr) };
    } catch {
      return { success: false, body: {} };
    }
  }
}
