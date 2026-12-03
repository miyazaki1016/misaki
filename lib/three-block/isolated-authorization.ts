// In-process synthetic authorization only. No production identity provider.
type Scope = Readonly<{ ownerUserId: string; characterId: string }>;
type Grant = Readonly<{ scope: Scope; tuningVersion: string; now: string }>;
type Prepared = { tuned: { scope: Scope; tuningVersion: string; expiresAt: string } };
export function assertIsolatedAuthorization(prepared: Prepared, grant: Grant): void {
  const { scope, tuningVersion, expiresAt } = prepared.tuned;
  if (!grant.scope.ownerUserId || !grant.scope.characterId || scope.ownerUserId !== grant.scope.ownerUserId || scope.characterId !== grant.scope.characterId) throw new Error('Unauthorized isolated scope');
  if (!grant.tuningVersion || tuningVersion !== grant.tuningVersion) throw new Error('Unauthorized isolated tuning version');
  if (!(Date.parse(expiresAt) > Date.parse(grant.now))) throw new Error('Expired isolated authorization');
}
