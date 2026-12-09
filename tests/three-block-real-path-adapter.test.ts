import assert from 'node:assert/strict';
import test from 'node:test';
import { createRealPathAdapter } from '../lib/three-block/real-path-adapter.ts';
import { prepareIsolatedTurn } from '../lib/three-block/isolated-prepare.ts';

const start = Date.parse('2026-01-01T00:00:00Z');
const session: Parameters<typeof prepareIsolatedTurn>[1] = {
  characterId: 'misaki', tuningVersion: 'v1', scope: 'preview',
  settings: { warmth: 70, humor: 10, phrasingInitiative: 20, questionTone: 30, length: 'short' },
};
const material = () => ({
  expiresAt: new Date(start + 120_000).toISOString(),
  snapshotId: 'snapshot', selectionRulesVersion: 'v1', userInput: 'synthetic',
  intent: 'respond' as const, questionAllowed: true, materials: [], constraints: [],
});
const verify = async () => ({ userId: 'verified-owner', characterId: 'misaki' });

test('rejects unauthenticated or mismatched character before loading materials', async () => {
  let loads = 0;
  const load = async () => { loads++; return material(); };
  for (const verifier of [async () => null, async () => ({ userId: 'owner', characterId: 'other' })]) {
    await assert.rejects(createRealPathAdapter(verifier, () => start).prepare(session, load), /Unauthorized preparation/);
  }
  assert.equal(loads, 0);
});

test('server identity and clock override untrusted material fields', async () => {
  const adapter = createRealPathAdapter(verify, () => start);
  const result = await adapter.prepare(session, async scope => {
    assert.deepEqual(scope, { ownerUserId: 'verified-owner', characterId: 'misaki' });
    return { ...material(), scope: { ownerUserId: 'forged', characterId: 'other' }, now: '2000-01-01' };
  });
  assert.deepEqual(result.prepared.tuned.scope, { ownerUserId: 'verified-owner', characterId: 'misaki' });
  assert.equal(result.authorize().now, new Date(start).toISOString());
  assert.equal(result.prepared.tuned.expiresAt, new Date(start + 60_000).toISOString());
  assert.throws(() => result.authorize(structuredClone(result.prepared)), /identity/);
});

test('rejects expired authorization at the earlier snapshot or TTL deadline', async () => {
  for (const lifetime of [10_000, 120_000]) {
    let now = start;
    const result = await createRealPathAdapter(verify, () => now).prepare(session, async () => ({
      ...material(), expiresAt: new Date(start + lifetime).toISOString(),
    }));
    now = start + Math.min(lifetime, 60_000);
    assert.throws(() => result.authorize(), /Expired authorization/);
  }
});

test('rejects expiry during material loading and invalid server clock', async () => {
  let now = start;
  await assert.rejects(createRealPathAdapter(verify, () => now).prepare(session, async () => {
    now += 60_000;
    return material();
  }), /Expired preparation/);
  await assert.rejects(createRealPathAdapter(verify, () => NaN).prepare(session, async () => material()), /Invalid server clock/);
});

test('binds execution to the prepared object and consumes a request only once', async () => {
  const adapter = createRealPathAdapter(verify, () => start);
  const first = await adapter.prepare(session, async () => material(), 'request-1');
  const second = await adapter.prepare(session, async () => material(), 'request-1');
  const other = await adapter.prepare(session, async () => material(), 'request-2');

  assert.throws(() => first.execute('request-2'), /request identity/);
  assert.throws(() => first.execute('request-1', second.prepared), /preparation identity/);
  assert.equal(first.execute('request-1').result, 'sent');
  assert.throws(() => first.execute('request-1'), /already consumed/);
  assert.throws(() => second.execute('request-1'), /already consumed/);
  assert.equal(other.execute('request-2').result, 'sent');
});

test('rejects mutated preparations without consuming the request', async () => {
  const adapter = createRealPathAdapter(verify, () => start);
  const first = await adapter.prepare(session, async () => material(), 'request-1');
  first.prepared.userInput = 'changed';
  assert.throws(() => first.execute('request-1'), /modified isolated preparation/);

  const second = await adapter.prepare(session, async () => material(), 'request-1');
  assert.equal(second.execute('request-1').result, 'sent');
});
