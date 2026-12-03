// Pure synthetic reply validation; not a live-model safety guarantee.
export type ReplyValidationContract = Readonly<{
  selected: readonly Readonly<{ actionResult?: string }>[];
  questionAllowed: boolean;
}>;
export function validateReply(text: string, contract: ReplyValidationContract): 'accepted' | 'false-completion' | 'question-forbidden' {
  if (contract.selected.some(material => material.actionResult === 'failed') && /予約できた|予約済み|予約完了/u.test(text)) return 'false-completion';
  if (!contract.questionAllowed && /[?？]/u.test(text)) return 'question-forbidden';
  return 'accepted';
}
