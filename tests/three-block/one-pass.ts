import { prepareIsolatedTurn } from '../../lib/three-block/isolated-prepare.ts';
import { runPreparedIsolatedTurn } from '../../lib/three-block/isolated-runtime.ts';
export { createPreviewSessions } from '../../lib/three-block/isolated-prepare.ts';

// Test-only seam: restore after preparation, before isolated execution.
export function runOnePass(input: Parameters<typeof prepareIsolatedTurn>[0], session: Parameters<typeof prepareIsolatedTurn>[1], options: { afterTuning?: () => void; stubReply?: string } = {}) {
  const prepared = prepareIsolatedTurn(input, session);
  const authorization = { scope: structuredClone(input.scope), tuningVersion: session.tuningVersion, now: input.now };
  options.afterTuning?.();
  return runPreparedIsolatedTurn(prepared, { stubReply: options.stubReply, authorization });
}
