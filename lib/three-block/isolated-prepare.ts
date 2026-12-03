import { DEFAULT_CONVERSATION_RULES } from './selection/lib/conversation-lab-decision.ts';
import { prepareScopedConversationHandoff } from './selection/lib/conversation-lab-pipeline.ts';
import type { ConversationLabScope, ScopedConversationCandidate } from './selection/lib/conversation-lab-scope.ts';
import { createTuningPreviewPair, validateTuningDraft, type TuningDraft } from './tuning/lib/conversation-tuning-preview.ts';

type Material = ScopedConversationCandidate & {
  source: { engine: string; version: string; evidence: string };
  forgotten: boolean;
  actionResult?: 'failed';
};
type Constraint = { id: string; kind: 'required' | 'forbidden'; value: string };
type Turn = {
  scope: ConversationLabScope;
  materials: Material[];
  now: string;
  expiresAt: string;
  snapshotId: string;
  selectionRulesVersion: string;
  userInput: string;
  intent: 'respond' | 'silent';
  questionAllowed: boolean;
  constraints: Constraint[];
};

// Synthetic approved-version pointer. Each session pins an immutable preview draft.
export function createPreviewSessions(current: TuningDraft, confirmedRestore: TuningDraft) {
  let approved = validateTuningDraft(current);
  const restoreTarget = validateTuningDraft(confirmedRestore);
  if (approved.characterId !== restoreTarget.characterId) throw new Error('Cross-character restore');
  return {
    start: () => approved,
    restore: () => { approved = restoreTarget; },
  };
}

const preparedSnapshots = new WeakMap<object, string>();
export function assertPreparedIntegrity(prepared: object): void {
  if (preparedSnapshots.get(prepared) !== JSON.stringify(prepared)) throw new Error('Untrusted or modified isolated preparation');
}

// Isolated preparation only; no network, persistence or production wiring.
export function prepareIsolatedTurn(input: Turn, session: TuningDraft) {
  const turn = structuredClone(input);
  const now = new Date(turn.now);
  if (!(Date.parse(turn.expiresAt) > now.getTime())) throw new Error('Invalid snapshot lifetime');
  if (typeof turn.questionAllowed !== 'boolean') throw new Error('Missing question decision');

  const candidateKey = ({ kind, id }: Material['candidate']) => `${kind}:${id}`;
  const originals = new Map(turn.materials.map(material => [candidateKey(material.candidate), material]));
  if (originals.size !== turn.materials.length) throw new Error('Duplicate synthetic material identity');
  const { handoff } = prepareScopedConversationHandoff(
    turn.materials.filter(material => !material.forgotten), turn.scope, DEFAULT_CONVERSATION_RULES,
    { snapshotId: turn.snapshotId, selectionRulesVersion: turn.selectionRulesVersion }, now,
  );
  const selected = handoff.selected.map(candidate => {
    const original = originals.get(candidateKey(candidate));
    if (!original) throw new Error('Missing synthetic source metadata');
    return { ...original, candidate };
  });
  const expiresAt = new Date(Math.min(Date.parse(turn.expiresAt), ...selected.map(({candidate}) =>
    candidate.expiresAt ? Date.parse(candidate.expiresAt) : Infinity))).toISOString();
  const selection = {
    schemaVersion: handoff.schemaVersion,
    selectionRulesVersion: handoff.selectionRulesVersion,
    snapshotId: handoff.snapshotId,
    scope: turn.scope,
    createdAt: turn.now,
    expiresAt,
    selected,
    intent: turn.intent,
    questionAllowed: turn.questionAllowed,
    constraints: turn.constraints,
  };
  const preview = createTuningPreviewPair({
    characterId: selection.scope.characterId,
    snapshotId: selection.snapshotId,
    selectionRulesVersion: selection.selectionRulesVersion,
    promptVersion: 'synthetic-prompt-v1',
    model: 'synthetic-stub',
    userInput: turn.userInput,
    selectedFacts: selection.selected.map(material => material.candidate.text),
    requiredConstraints: selection.constraints.filter(c => c.kind === 'required').map(c => c.value),
    forbiddenConstraints: selection.constraints.filter(c => c.kind === 'forbidden').map(c => c.value),
    questionAllowed: selection.questionAllowed,
  }, session, session);
  const tuned = {
    ...structuredClone(selection),
    snapshotId: preview.fixture.snapshotId,
    selectionRulesVersion: preview.fixture.selectionRulesVersion,
    questionAllowed: preview.fixture.questionAllowed,
    tuningVersion: preview.baseline.tuningVersion,
    settings: preview.baseline.settings,
    promptVersion: preview.fixture.promptVersion,
  };

  const prepared = { selection, tuned, userInput: preview.fixture.userInput };
  preparedSnapshots.set(prepared, JSON.stringify(prepared));
  return prepared;
}
