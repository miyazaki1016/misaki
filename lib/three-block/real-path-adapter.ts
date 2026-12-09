// Server-side preparation and single-use synthetic execution.
import { assertIsolatedAuthorization } from './isolated-authorization.ts';
import { runPreparedIsolatedTurn } from './isolated-runtime.ts';
import { assertPreparedIntegrity, prepareIsolatedTurn } from './isolated-prepare.ts';

type Turn = Parameters<typeof prepareIsolatedTurn>[0];
type Session = Parameters<typeof prepareIsolatedTurn>[1];
type Scope = Readonly<Turn['scope']>;
type Prepared = ReturnType<typeof prepareIsolatedTurn>;
type MaterialInput = Omit<Turn, 'scope' | 'now'>;
type VerifiedContext = Readonly<{ userId: string; characterId: string }>;
const TTL_MS = 60_000;

// The verifier must be supplied by trusted server code, never by a request body.
export function createRealPathAdapter(verify: () => Promise<VerifiedContext | null>, clock: () => number = Date.now) {
  const consumedRequestIds = new Set<string>();
  return {
    async prepare(session: Session, load: (scope: Scope) => Promise<MaterialInput>, boundRequestId?: string) {
      const principal = await verify();
      if (!principal?.userId || !principal.characterId || principal.characterId !== session.characterId || !session.tuningVersion) {
        throw new Error('Unauthorized preparation');
      }
      const scope = Object.freeze({ ownerUserId: principal.userId, characterId: principal.characterId });
      const pinned = structuredClone(session);
      const issued = clock();
      if (!Number.isFinite(issued)) throw new Error('Invalid server clock');
      const material = await load(scope);
      const expires = Math.min(issued + TTL_MS, Date.parse(material.expiresAt));
      const now = clock();
      if (!Number.isFinite(now) || now < issued || !(expires > now)) throw new Error('Expired preparation');
      const prepared = prepareIsolatedTurn({ ...material, scope, now: new Date(now).toISOString(), expiresAt: new Date(expires).toISOString() }, pinned);
      const deadline = Math.min(expires, Date.parse(prepared.tuned.expiresAt));
      function authorize(candidate: Prepared = prepared) {
        if (candidate !== prepared) throw new Error('Unauthorized preparation identity');
        assertPreparedIntegrity(candidate);
        const current = clock();
        if (!Number.isFinite(current) || current < now || !(deadline > current)) throw new Error('Expired authorization');
        const grant = { scope, tuningVersion: pinned.tuningVersion, now: new Date(current).toISOString() };
        assertIsolatedAuthorization(candidate, grant);
        return grant;
      }
      authorize();
      return {
        prepared,
        authorize,
        execute(usageRequestId: string, candidate: Prepared = prepared) {
          if (!usageRequestId || usageRequestId !== boundRequestId) {
            throw new Error('Unauthorized request identity');
          }
          const authorization = authorize(candidate);
          if (consumedRequestIds.has(usageRequestId)) throw new Error('Request already consumed');
          consumedRequestIds.add(usageRequestId);
          return runPreparedIsolatedTurn(candidate, { authorization });
        },
      };
    },
  };
}
