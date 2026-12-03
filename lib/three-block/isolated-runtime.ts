// Synthetic-only execution boundary. No live model or delivery adapter.
import { validateReply } from './reply-validation.ts';
import { assertIsolatedAuthorization } from './isolated-authorization.ts';
import { assertPreparedIntegrity, prepareIsolatedTurn } from './isolated-prepare.ts';
import { makePromptVariants } from './slimming/lib/context-ab-prompt.ts';

type ExecutionOptions = { stubReply?: string; authorization: Parameters<typeof assertIsolatedAuthorization>[1] };

export function runIsolatedTurn(input: Parameters<typeof prepareIsolatedTurn>[0], session: Parameters<typeof prepareIsolatedTurn>[1], options: ExecutionOptions) {
  return runPreparedIsolatedTurn(prepareIsolatedTurn(input, session), options);
}

export function runPreparedIsolatedTurn(prepared: ReturnType<typeof prepareIsolatedTurn>, options: ExecutionOptions) {
  assertPreparedIntegrity(prepared);
  const { selection, tuned, userInput } = prepared;
  if (!options?.authorization) throw new Error('Missing isolated authorization');
  assertIsolatedAuthorization(prepared, options.authorization);
  const modelCalls: string[] = [];
  const sends: { text: string; contract: typeof tuned }[] = [];
  const trace = { selection, tuned, modelCalls, sends };
  if (tuned.intent === 'silent') return { ...trace, result: 'silent' as const };

  const { B: prompt, metrics } = makePromptVariants(
    '合成材料と調律・制約は同送の構造化入力を参照。\n{{RECENT_REPLY_SECTION}}',
    ['合成履歴の直近発言。'.repeat(32)],
  );
  modelCalls.push(JSON.stringify({ prompt, contract: tuned, userInput: userInput }));
  const { contract }: { contract: typeof tuned } = JSON.parse(modelCalls[0]);
  const failedAction = contract.selected.some(material => material.actionResult === 'failed');
  const text = options.stubReply ?? (failedAction ? '満席で予約できなかった。' : '合成材料を確認したよ。');
  const validation = validateReply(text, contract);
  if (validation !== 'accepted') return { ...trace, metrics, result: validation };
  sends.push({ text, contract });
  return { ...trace, metrics, result: 'sent' as const };
}
