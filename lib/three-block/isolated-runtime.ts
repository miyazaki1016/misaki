// Synthetic-only execution boundary. No live model or delivery adapter.
import { prepareIsolatedTurn } from './isolated-prepare.ts';
import { makePromptVariants } from './slimming/lib/context-ab-prompt.ts';

export function runIsolatedTurn(input: Parameters<typeof prepareIsolatedTurn>[0], session: Parameters<typeof prepareIsolatedTurn>[1], options: { stubReply?: string } = {}) {
  return runPreparedIsolatedTurn(prepareIsolatedTurn(input, session), options);
}

export function runPreparedIsolatedTurn(prepared: ReturnType<typeof prepareIsolatedTurn>, options: { stubReply?: string } = {}) {
  const { selection, tuned, userInput } = prepared;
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
  if (failedAction && /予約できた|予約済み|予約完了/u.test(text)) {
    return { ...trace, metrics, result: 'false-completion' as const };
  }
  if (!contract.questionAllowed && /[?？]/u.test(text)) {
    return { ...trace, metrics, result: 'question-forbidden' as const };
  }
  sends.push({ text, contract });
  return { ...trace, metrics, result: 'sent' as const };
}
