import { createRealPathAdapter } from './real-path-adapter.ts';
import type { TuningDraft } from './tuning/lib/conversation-tuning-preview.ts';

const preview: TuningDraft = {
  characterId: 'misaki-isolated-preview',
  tuningVersion: 'synthetic-v1',
  scope: 'preview',
  settings: { warmth: 50, humor: 0, phrasingInitiative: 0, questionTone: 0, length: 'short' },
};

type Schedule = (task: () => Promise<void>) => void;

// The chat route supplies the verified user and validated request ID.
export function scheduleChatShadow(enabled: boolean, userId: string, requestId: string, schedule: Schedule) {
  if (!enabled) return;
  try {
    schedule(async () => {
      try {
        const adapter = createRealPathAdapter(async () => ({ userId, characterId: preview.characterId }));
        const turn = await adapter.prepare(preview, async () => ({
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          snapshotId: requestId,
          selectionRulesVersion: 'v1',
          userInput: '合成の会話入力',
          intent: 'respond',
          questionAllowed: false,
          materials: [],
          constraints: [],
        }), requestId);
        console.info('three-block shadow result', turn.execute(requestId).result);
      } catch {
        console.warn('three-block shadow failed');
      }
    });
  } catch {
    console.warn('three-block shadow scheduling failed');
  }
}
