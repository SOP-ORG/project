import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { setupWorkspace, checkWorkspace } from '../scripts/stripe-local.mjs';

test('team setup preserves personal files and checks server-only test credentials without disclosure', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'stripe-team-'));
  try {
    for (const path of ['server', 'src/environments', 'public']) await mkdir(resolve(root, path), { recursive: true });
    for (const path of [
      'server/.env.stripe-team.example',
      'src/environments/environment.local.example.ts',
      'src/environments/environment.stripe-primary.example.ts',
    ]) await writeFile(resolve(root, path), 'example');
    const app = 'export const environment = { firebase: { projectId: "team" }, api: {} };';
    const credentials = ['STRIPE_SECRET_KEY=sk_test_unitOnly', 'STRIPE_PUBLISHABLE_KEY=pk_test_unitOnly', 'STRIPE_WEBHOOK_SECRET=whsec_unitOnly'].join('\n');
    await writeFile(resolve(root, 'src/environments/environment.local.ts'), app);
    await writeFile(resolve(root, 'server/.env.local'), credentials);
    await setupWorkspace(root);
    assert.equal(await readFile(resolve(root, 'src/environments/environment.local.ts'), 'utf8'), app);
    assert.equal(await readFile(resolve(root, 'server/.env.local'), 'utf8'), credentials);
    assert.equal(await readFile(resolve(root, 'src/environments/environment.stripe-primary.local.ts'), 'utf8'), 'example');
    await writeFile(resolve(root, 'src/environments/environment.stripe-primary.local.ts'), 'stripePrimaryPayments: true');
    assert.deepEqual(await checkWorkspace(root), []);
    await writeFile(resolve(root, 'public/leak.js'), 'const secret = "sk_test_clientLeak";');
    await writeFile(resolve(root, 'server/.env.local'), credentials.replace('sk_test_unitOnly', 'sk_live_forbidden'));
    const problems = await checkWorkspace(root);
    assert.ok(problems.some((p) => p.includes('STRIPE_SECRET_KEY')));
    assert.ok(problems.some((p) => p.includes('public/leak.js')));
    assert.doesNotMatch(problems.join('\n'), /sk_live_forbidden|sk_test_clientLeak|whsec_unitOnly/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
