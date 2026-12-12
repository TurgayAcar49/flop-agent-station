import { readdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const inputs = ['package.json', 'package-lock.json', '.env.example', '.gitignore'];
for (const directory of ['src', 'scripts', 'web', 'test', '.github/workflows']) {
  for (const filename of await readdir(directory)) inputs.push(directory + '/' + filename);
}
for (const filename of inputs) {
  if (filename.endsWith('.mjs')) execFileSync(process.execPath, ['--check', filename], { stdio: 'inherit' });
  const source = await readFile(filename, 'utf8');
  if (/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:ghp|gho|ghs)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/.test(source)) {
    throw new Error('Credential pattern found in ' + filename);
  }
}
