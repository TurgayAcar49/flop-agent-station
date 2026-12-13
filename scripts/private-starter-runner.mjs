import { isAbsolute, relative, resolve, sep } from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';

export function inside(candidate, parent) {
  const path = relative(parent, candidate);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep));
}

export async function runPrivateStarter() {
  const env = process.env;
  if (process.platform !== 'linux' || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'self-hosted' ||
      env.FLOP_PRIVATE_STARTER_JOB !== 'true' || !isAbsolute(env.FLOP_AUTOMATION_DIR ?? '') ||
      !isAbsolute(env.GITHUB_WORKSPACE ?? '') || !isAbsolute(env.GITHUB_EVENT_PATH ?? '')) {
    throw new Error('runner-configuration-required');
  }
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'));
  if (event.repository?.private !== true || env.GITHUB_REF_NAME !== event.repository.default_branch ||
      !['workflow_dispatch', 'schedule'].includes(env.GITHUB_EVENT_NAME)) throw new Error('runner-not-authorized');
  const dir = await realpath(env.FLOP_AUTOMATION_DIR);
  const workspace = await realpath(env.GITHUB_WORKSPACE);
  if (inside(dir, workspace) || inside(workspace, dir)) throw new Error('persistent-dir-must-be-separate');
  const settings = await realpath(resolve(dir, '.env'));
  const file = await stat(settings);
  if (!inside(settings, dir) || !file.isFile() || (file.mode & 0o077) !== 0 || file.uid !== process.getuid()) {
    throw new Error('runner-settings-must-be-private');
  }
  const statDir = await stat(dir);
  if (!statDir.isDirectory() || (statDir.mode & 0o077) !== 0 || statDir.uid !== process.getuid()) throw new Error('runner-dir-must-be-private');
  process.chdir(dir);
  process.loadEnvFile(settings);
  process.argv.push('--automatic', '--submit', '--cycle', '--private-runner');
  await import('../src/claim.mjs');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.dirname, 'private-starter-runner.mjs')) {
  try {
    await runPrivateStarter();
  } catch {
    console.log(JSON.stringify({ operation: 'private-starter', status: 'runner-blocked' }));
    process.exitCode = 1;
  }
}
