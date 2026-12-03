import assert from 'node:assert/strict';
import test from 'node:test';
import { assertIsolatedAuthorization } from '../lib/three-block/isolated-authorization.ts';
import { prepareIsolatedTurn } from '../lib/three-block/isolated-prepare.ts';
import { runIsolatedTurn, runPreparedIsolatedTurn } from '../lib/three-block/isolated-runtime.ts';
import { validateReply } from '../lib/three-block/reply-validation.ts';
import { createPreviewSessions, runOnePass } from './three-block/one-pass.ts';

type Turn = Parameters<typeof runOnePass>[0];
type Draft = Parameters<typeof createPreviewSessions>[0];
const scope = { ownerUserId: 'synthetic-owner', characterId: 'synthetic-misaki' };
const draft = (tuningVersion: string, warmth: number): Draft => ({
  tuningVersion, characterId: scope.characterId, scope: 'preview',
  settings: { warmth, humor: 10, phrasingInitiative: 20, questionTone: 30, length: 'short' },
});
const current = draft('synthetic-C', 70);
const restored = draft('synthetic-A', 30);

function fixture(): Turn {
  return {
    scope, now: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:05:00.000Z',
    snapshotId: 'synthetic-snapshot-1', selectionRulesVersion: 'synthetic-selection-v1',
    userInput: 'さっきのことを教えて。', intent: 'respond', questionAllowed: true,
    materials: [{
      ownerUserId: scope.ownerUserId,
      candidate: {
        kind: 'body-clock', id: 'synthetic-1', text: '合成の生活イベント', priority: 4.5,
        expiresAt: '2026-01-01T00:03:00.000Z', alreadyUsed: false, cancelled: false,
      },
      visibility: {
        participatingCharacterIds: [scope.characterId], witnessingCharacterIds: [], explicitlySharedWithCharacterIds: [],
      },
      source: { engine: 'synthetic-body-clock', version: 'fixture-v3', evidence: 'synthetic-evidence-1' },
      forgotten: false,
    }],
    constraints: [
      { id: 'required-1', kind: 'required', value: '合成材料の結果を保つ' },
      { id: 'forbidden-1', kind: 'forbidden', value: '未確認の結果を断定しない' },
    ],
  };
}

test('1. one approved material and its contract survive selection, tuning, slimming and one send', () => {
  const input = fixture();
  const run = runOnePass(input, createPreviewSessions(current, restored).start());
  const selection = {
    schemaVersion: 1, selectionRulesVersion: input.selectionRulesVersion, snapshotId: input.snapshotId,
    scope, createdAt: input.now, expiresAt: '2026-01-01T00:03:00.000Z', selected: input.materials,
    intent: input.intent, questionAllowed: true, constraints: input.constraints,
  };
  const tuned = { ...selection, tuningVersion: current.tuningVersion, settings: current.settings, promptVersion: 'synthetic-prompt-v1' };
  assert.equal(run.result, 'sent');
  assert.deepEqual(run.selection, selection);
  assert.deepEqual(run.tuned, tuned);
  assert.equal(run.modelCalls.length, 1);
  assert.deepEqual(JSON.parse(run.modelCalls[0]).contract, tuned);
  assert.ok(run.metrics && run.metrics.savedChars > 0);
  assert.deepEqual(run.sends, [{ text: '合成材料を確認したよ。', contract: tuned }]);
});

test('2. failed action is reported as failed and a forged completion fixture is rejected', () => {
  const input = fixture();
  input.materials[0].actionResult = 'failed';
  input.materials[0].candidate.text = '満席で予約できなかった';
  const session = createPreviewSessions(current, restored).start();
  const run = runOnePass(input, session);
  assert.equal(JSON.parse(run.modelCalls[0]).contract.selected[0].actionResult, 'failed');
  assert.deepEqual(run.sends.map(send => send.text), ['満席で予約できなかった。']);
  const falseCompletion = runOnePass(input, session, { stubReply: '予約できたよ。' });
  assert.equal(falseCompletion.result, 'false-completion');
  assert.equal(falseCompletion.modelCalls.length, 1);
  assert.deepEqual(falseCompletion.sends, []);
});

test('3. explicit silence produces zero calls and zero sends even with empty selection', () => {
  const run = runOnePass({ ...fixture(), intent: 'silent', materials: [] }, current,
    { stubReply: '送信されてはいけない合成文。' });
  assert.equal(run.result, 'silent');
  assert.deepEqual(run.selection.selected, []);
  assert.deepEqual(run.modelCalls, []);
  assert.deepEqual(run.sends, []);
});

test('4. normal restore during a silent turn affects only the next session', () => {
  const sessions = createPreviewSessions(current, restored);
  const existing = sessions.start();
  const run = runOnePass({ ...fixture(), intent: 'silent', questionAllowed: false }, existing,
    { afterTuning: sessions.restore });
  assert.equal(run.result, 'silent');
  assert.equal(run.tuned.tuningVersion, current.tuningVersion);
  assert.equal(run.tuned.questionAllowed, false);
  assert.deepEqual(run.modelCalls, []);
  assert.deepEqual(run.sends, []);
  assert.equal(runOnePass(fixture(), existing).sends[0].contract.tuningVersion, current.tuningVersion);
  const next = runOnePass(fixture(), sessions.start()).sends[0].contract;
  assert.equal(next.tuningVersion, restored.tuningVersion);
  assert.deepEqual(next.settings, restored.settings);
});

test('5. a generated question is blocked when questions are forbidden', () => {
  const stubReply = '次も聞きたい？';
  const denied = runOnePass({ ...fixture(), questionAllowed: false }, current, { stubReply });
  assert.equal(denied.modelCalls.length, 1);
  assert.equal(JSON.parse(denied.modelCalls[0]).contract.questionAllowed, false);
  assert.equal(denied.result, 'question-forbidden');
  assert.deepEqual(denied.sends, []);
  assert.equal(runOnePass(fixture(), current, { stubReply }).sends[0].text, stubReply);
});

 test('6. test-only restore seam runs once and preserves the prepared responding turn', () => {
  const sessions = createPreviewSessions(current, restored);
  let calls = 0;
  const run = runOnePass(fixture(), sessions.start(), { afterTuning: () => { calls++; sessions.restore(); } });
  assert.equal(calls, 1);
  assert.equal(run.result, 'sent');
  assert.equal(run.modelCalls.length, 1);
  assert.equal(run.sends.length, 1);
  assert.equal(run.sends[0].contract.tuningVersion, current.tuningVersion);
  assert.equal(runOnePass(fixture(), sessions.start()).tuned.tuningVersion, restored.tuningVersion);
});

test('7. tuning version changes preserve the selection and prompt contract', () => {
  const input = fixture();
  const a = runOnePass(input, current);
  const b = runOnePass(input, restored);
  assert.deepEqual(a.selection, b.selection);
  const { tuningVersion: av, settings: as, ...ac } = a.tuned;
  const { tuningVersion: bv, settings: bs, ...bc } = b.tuned;
  assert.notEqual(av, bv);
  assert.notDeepEqual(as, bs);
  assert.deepEqual(ac, bc);
  assert.deepEqual(JSON.parse(a.modelCalls[0]).contract, a.tuned);
  assert.deepEqual(JSON.parse(b.modelCalls[0]).contract, b.tuned);
});

test('8. pinned version is immutable despite caller mutation and repeated restore', () => {
  const mutable = { ...current, settings: { ...current.settings } };
  const sessions = createPreviewSessions(mutable, restored);
  const pinned = sessions.start();
  mutable.settings.warmth = 1;
  sessions.restore();
  sessions.restore();
  assert.equal(runOnePass(fixture(), pinned).tuned.settings.warmth, current.settings.warmth);
  assert.deepEqual(runOnePass(fixture(), sessions.start()).tuned.settings, restored.settings);
  assert.ok(Object.isFrozen(pinned) && Object.isFrozen(pinned.settings));
});

test('9. invalid tuning version and cross-character restore fail closed', () => {
  assert.throws(() => runOnePass(fixture(), { ...current, tuningVersion: '' }), /Invalid preview tuning draft/);
  assert.throws(() => createPreviewSessions(current, { ...restored, characterId: 'other' }), /Cross-character restore/);
  assert.throws(() => runOnePass(fixture(), { ...current, characterId: 'other' }), /Cross-character preview scope rejected/);
});

test('10. independent reply validation preserves rejection precedence and accepted text', () => {
  const contract = { selected: [{ actionResult: 'failed' }], questionAllowed: false };
  for (const text of ['予約できた？', '予約済み', '予約完了']) assert.equal(validateReply(text, contract), 'false-completion');
  for (const text of ['確認する？', '確認する?']) assert.equal(validateReply(text, contract), 'question-forbidden');
  assert.equal(validateReply('満席で予約できなかった。', contract), 'accepted');
  assert.equal(validateReply('予約できた？', { selected: [], questionAllowed: true }), 'accepted');
});

test('11. synthetic authorization rejects wrong scope, version and expiry', () => {
  const input = fixture();
  const prepared = prepareIsolatedTurn(input, current);
  const grant = { scope, tuningVersion: current.tuningVersion, now: input.now };
  assert.doesNotThrow(() => assertIsolatedAuthorization(prepared, grant));
  assert.throws(() => assertIsolatedAuthorization(prepared, { ...grant, scope: { ...scope, ownerUserId: 'other' } }), /Unauthorized isolated scope/);
  assert.throws(() => assertIsolatedAuthorization(prepared, { ...grant, scope: { ...scope, characterId: 'other' } }), /Unauthorized isolated scope/);
  assert.throws(() => assertIsolatedAuthorization(prepared, { ...grant, tuningVersion: restored.tuningVersion }), /Unauthorized isolated tuning version/);
  assert.throws(() => assertIsolatedAuthorization(prepared, { ...grant, now: prepared.tuned.expiresAt }), /Expired isolated authorization/);
});
test('12. prepared execution rejects cloned and modified preparations', () => {
  const prepared = prepareIsolatedTurn(fixture(), current);
  const options = { authorization: { scope, tuningVersion: current.tuningVersion, now: fixture().now } };
  assert.throws(() => runPreparedIsolatedTurn(structuredClone(prepared), options), /Untrusted or modified/);
  prepared.tuned.questionAllowed = false;
  assert.throws(() => runPreparedIsolatedTurn(prepared, options), /Untrusted or modified/);
});

test('13. both execution entry points require an explicit matching synthetic grant', () => {
  const input = fixture();
  const prepared = prepareIsolatedTurn(input, current);
  const grant = { scope, tuningVersion: current.tuningVersion, now: input.now };
  const missing = {} as Parameters<typeof runPreparedIsolatedTurn>[1];
  assert.throws(() => runPreparedIsolatedTurn(prepared, missing), /Missing isolated authorization/);
  assert.throws(() => runIsolatedTurn(input, current, missing), /Missing isolated authorization/);
  for (const authorization of [
    { ...grant, scope: { ...scope, ownerUserId: 'other' } },
    { ...grant, scope: { ...scope, characterId: 'other' } },
    { ...grant, tuningVersion: restored.tuningVersion },
    { ...grant, now: prepared.tuned.expiresAt },
  ]) {
    assert.throws(() => runPreparedIsolatedTurn(prepared, { authorization }), /Unauthorized|Expired/);
    assert.throws(() => runIsolatedTurn(input, current, { authorization }), /Unauthorized|Expired/);
  }
  assert.equal(runPreparedIsolatedTurn(prepared, { authorization: grant }).result, 'sent');
  assert.equal(runIsolatedTurn(input, current, { authorization: grant }).result, 'sent');
  assert.throws(() => runIsolatedTurn({ ...input, intent: 'silent' }, current, missing), /Missing isolated authorization/);
});
