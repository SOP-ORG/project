import { copyFile, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));

// COPYFILE_EXCL deliberately preserves every developer's existing files.
export async function setupWorkspace(directory = root) {
  for (const [source, target] of [
    ['src/environments/environment.local.example.ts', 'src/environments/environment.local.ts'],
    ['src/environments/environment.stripe-primary.example.ts', 'src/environments/environment.stripe-primary.local.ts'],
    ['server/.env.stripe-team.example', 'server/.env.local'],
  ]) {
    try {
      await copyFile(resolve(directory, source), resolve(directory, target), constants.COPYFILE_EXCL);
      console.log(`Created ${target}`);
    } catch (error) {
      if (error.code !== 'EEXIST') throw new Error(`Cannot create ${target}`);
      console.log(`Kept existing ${target}`);
    }
  }
}

export async function checkWorkspace(directory = root) {
  const problems = [];
  const read = async (path) => {
    try { return await readFile(resolve(directory, path), 'utf8'); }
    catch { problems.push(`Missing ${path}; run npm run stripe:setup`); return ''; }
  };
  // Inspect the file, not inherited shell values; never print values or parser errors.
  let env = {};
  try { env = parseEnv(await read('server/.env.local')); }
  catch { problems.push('Cannot parse server/.env.local'); }
  for (const [key, pattern] of [
    ['STRIPE_SECRET_KEY', /^sk_test_[A-Za-z0-9]+$/],
    ['STRIPE_PUBLISHABLE_KEY', /^pk_test_[A-Za-z0-9]+$/],
    ['STRIPE_WEBHOOK_SECRET', /^whsec_[A-Za-z0-9]+$/],
  ]) {
    if (!pattern.test(env[key]?.trim() ?? '')) problems.push(`Set a valid test value for ${key} in server/.env.local`);
  }
  const app = await read('src/environments/environment.local.ts');
  if (/projectId\s*:\s*['"]REPLACE_ME/.test(app)) problems.push('Complete Firebase settings in environment.local.ts');
  if (/users:\s*`\$\{MOCKAPI\}/.test(app) && /const MOCKAPI\s*=\s*['"]https:\/\/REPLACE_ME/.test(app))
    problems.push('Complete MockAPI settings in environment.local.ts');
  const primary = await read('src/environments/environment.stripe-primary.local.ts');
  if (!/stripePrimaryPayments\s*:\s*true/.test(primary)) problems.push('Enable stripePrimaryPayments in the local primary profile');
  async function scan(path) {
    for (const entry of await readdir(resolve(directory, path), { withFileTypes: true })) {
      const file = `${path}/${entry.name}`;
      if (entry.isDirectory()) await scan(file);
      else if (/\.(ts|js|mjs|json|html|txt|env)$/i.test(entry.name)) {
        const content = await read(file);
        if (/\b(?:sk_(?:test|live)_|whsec_)[A-Za-z0-9]+/.test(content))
          problems.push(`Remove server-only Stripe credentials from ${file}`);
      }
    }
  }
  await scan('src');
  await scan('public');
  return problems;
}

async function main() {
  const command = process.argv[2];
  if (command === 'setup') return setupWorkspace();
  if (!['check', 'server', 'app'].includes(command)) throw new Error('Use setup, check, server or app');
  const problems = await checkWorkspace();
  if (problems.length) {
    problems.forEach((problem) => console.error(problem));
    process.exitCode = 1;
    return;
  }
  console.log('Local file checks passed. Sandbox identity and webhook delivery still need verification; see docs/stripe-local-ar.md.');
  if (command === 'check') return;
  // The canonical team workflow uses the existing primary workspace, not fixtures.
  // Keep process overrides out of personal files. Clear inherited Stripe settings
  // so the backend actually uses the matching values checked in server/.env.local.
  const childEnv = { ...process.env };
  for (const key of Object.keys(childEnv)) if (key.startsWith('STRIPE_')) delete childEnv[key];
  Object.assign(childEnv, {
    STRIPE_PRIMARY_ENABLED: '1', STRIPE_LOCAL_FIXTURES: '0',
    STRIPE_APP_ORIGIN: 'http://localhost:4200', STRIPE_PORT: '3001',
  });
  const args = command === 'server'
    ? ['server/stripe-server.mjs']
    : ['node_modules/@angular/cli/bin/ng.js', 'serve', '--configuration', 'stripe-primary', '--port', '4200'];
  const child = spawn(process.execPath, args, { cwd: root, env: childEnv, stdio: 'inherit' });
  child.once('error', () => { console.error('Could not launch the local process'); process.exitCode = 1; });
  child.once('exit', (code) => { process.exitCode = code ?? 1; });
  process.once('SIGINT', () => child.kill('SIGINT'));
  process.once('SIGTERM', () => child.kill('SIGTERM'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error('Stripe local setup failed; check file permissions and local configuration.'); process.exitCode = 1; });
}
