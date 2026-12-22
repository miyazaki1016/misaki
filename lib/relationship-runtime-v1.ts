import { anonymousInferenceState } from "../supabase/functions/_shared/anonymous-memory-expiry";
import { createServerSupabase, loadTemporaryRoot, editTemporaryRootWhenIdle, openTemporaryState, type RootState } from "./canonical-state";
import { createLegacyRelationshipActingState } from "./relationship-acting-guide";
import { engineEnabled, PROCESSING_VERSION, applyTemporaryEvidence, AXES, type Snapshot, type Turn } from "./relationship-engine-v1";
import { analyzeRelationshipEvidence, criticalCandidates, validateCriticalEvent } from "./relationship-analyzer-v1";
import { CanonicalRelationshipStore, processRelationshipTurn } from "./relationship-processing-v1";
import { createGeminiTelemetrySink } from "./gemini-usage-telemetry-server";

// Local deduplication is an optimization; DB leases serialize distributed workers.
const running = new Map<string, Promise<void>>();
const followups = new Map<string, Promise<void>>();
export function enqueueTemporaryTurn(root: RootState, turn: Turn): Snapshot | undefined {
  if (!engineEnabled()) return root.relationshipEngine;
  const snapshot = root.relationshipEngine ?? { state: createLegacyRelationshipActingState(root.relationshipPoints), version: 0, episodes: [], appliedPatterns: [], processed: [], pending: [], criticalEvents: [] };
  return snapshot.processed.includes(turn.requestId) || snapshot.pending.some(t => t.requestId === turn.requestId)
    ? snapshot : { ...snapshot, pending: [...snapshot.pending, turn] };
}

async function analyzeTemporarySnapshot(root: RootState, save?: (snapshot: Snapshot) => Promise<void>, check?: () => Promise<void>, telemetryUserId: string | null = null) {
  let snapshot = root.relationshipEngine!;
  for (const turn of snapshot.pending) {
    const history = root.history as any[];
    if (!history?.some(t => t.requestId === turn.requestId && t.role === "user" && t.text === turn.message) ||
      !history.some(t => t.requestId === turn.requestId && t.role === "misaki" && t.text === turn.reply)) throw new Error("temporary_canonical_turn_required");
    // Pending turn remains encrypted/durable if validation or analysis fails.
    for (const type of criticalCandidates(turn.message)) {
      const events = snapshot.criticalEvents ?? [];
      if (events.some(e => e.request_id === turn.requestId && e.event_type === type)) continue;
      await check?.();
      const confirmed = await validateCriticalEvent(turn, type, events, createGeminiTelemetrySink("critical_validator", telemetryUserId, turn.requestId));
      await check?.();
      if (confirmed) {
        snapshot = { ...snapshot, state: { ...snapshot.state,
          relationshipStatus: type === "romantic_acceptance" ? "romantic_partner" : type === "relationship_end" ? "none" : snapshot.state.relationshipStatus },
          version: snapshot.version + 1, criticalEvents: [...events, { request_id: turn.requestId, event_type: type }] };
      }
    }
    await check?.();
    const evidence = await analyzeRelationshipEvidence(turn, createGeminiTelemetrySink("relationship_analyzer", telemetryUserId, turn.requestId));
    await check?.();
    snapshot = applyTemporaryEvidence(snapshot, turn, evidence);
    if (save) await save(snapshot);
  }
  return snapshot;
}

async function runAnonymous(userId: string) {
  let root = await loadTemporaryRoot(userId, null);
  const active = anonymousInferenceState(root, Date.now());
  if (!active.relationshipEngine) return;
  await analyzeTemporarySnapshot(active, async snapshot => {
    if (!await editTemporaryRootWhenIdle(userId, { ...root, relationshipEngine: snapshot })) {
      // Pending turn stays in the canonical root for the next post-save worker.
      throw new Error("temporary_analysis_deferred_for_chat");
    }
    root = await loadTemporaryRoot(userId, null);
  }, undefined, userId);
}

async function runPermanent(userId: string) {
  // Import and ordinary processing share the claimed per-user lease.
  const store = new CanonicalRelationshipStore(createServerSupabase());
  // Scan saved canonical turns chronologically; one failed predecessor stops later application.
  const turns = await store.rows("misaki_relationship_events", userId, q => q.eq("event_type", "chat_turn_completed").order("id", { ascending: true }));
  const ledgers = await store.rows("misaki_relationship_processing", userId, q => q.eq("processing_version", PROCESSING_VERSION));
  // Do not analyze pre-cutover history with a new model/version.
  const boundary = process.env.MISAKI_RELATIONSHIP_ENGINE_START_AT;
  if (!boundary || !Number.isFinite(Date.parse(boundary))) throw new Error("relationship_start_boundary_required");
  let count = 0;
  for (const turn of turns) {
    if (Date.parse(turn.created_at) < Date.parse(boundary)) continue;
    if (ledgers.some(l => l.request_id === turn.request_id && l.status === "applied")) continue;
    if (++count > 3) break;
    const result = await processRelationshipTurn(store, userId, turn.request_id,
      t => analyzeRelationshipEvidence(t, createGeminiTelemetrySink("relationship_analyzer", userId, t.requestId)),
      (t, type, events) => validateCriticalEvent(t, type, events, createGeminiTelemetrySink("critical_validator", userId, t.requestId)),
      (check, token) => importPermanentRelationship(userId, turn.request_id, token, check));
    if (result.status === "deferred") break;
  }
}

/** Called via Next after(): never changes an already-successful chat/quota receipt. */
export async function resumeRelationshipProcessing(userId: string, anonymous: boolean) {
  if (!engineEnabled()) return;
  const key = `${userId}:${anonymous}`;
  const inFlight = running.get(key);
  if (inFlight) {
    if (!anonymous) return inFlight;
    // A newer successful turn can finish while an older worker is being
    // deferred by the receipt fence. Coalesce one fresh pass after it exits,
    // instead of losing the post-save wakeup. No pass without a new trigger.
    const queued = followups.get(key);
    if (queued) return queued;
    const next = inFlight.then(() => {
      followups.delete(key);
      return resumeRelationshipProcessing(userId, true);
    });
    followups.set(key, next);
    return next;
  }
  const task = (anonymous ? runAnonymous(userId) : runPermanent(userId))
    .catch(() => { console.error("RELATIONSHIP V1 PROCESSING RETRY REQUIRED"); })
    .finally(() => running.delete(key));
  running.set(key, task);
  return task;
}

export async function importPermanentRelationship(userId: string, requestId: string, token: string, check: () => Promise<void>) {
  if (!engineEnabled()) return;
  await check();
  const db = createServerSupabase();
  const { data: imported, error: importError } = await db.from("misaki_relationship_temporary_v1_imports").select("user_id").eq("user_id", userId).maybeSingle();
  if (importError) throw new Error("relationship_import_read_failed");
  if (imported) return;
  const { data: root, error } = await db.from("misaki_temporary_roots").select("token,revision,expires_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("relationship_import_root_read_failed");
  if (!root) return;
  // An expired anonymous checkpoint is no longer importable and must not poison
  // permanent Relationship processing. Invalid/unverifiable live roots still fail closed.
  if (Date.parse(root.expires_at) <= Date.now()) return;
  const verified = openTemporaryState(root.token);
  if (!verified) throw new Error("relationship_import_root_invalid");
  const active = anonymousInferenceState(verified.state, Date.now());
  let snapshot = active.relationshipEngine;
  if (!snapshot) return;
  // Once auth is permanent the temporary writer rejects writes. Finish the frozen
  // verified trajectory in memory and materialize atomically through the import RPC.
  if (snapshot.pending.length) snapshot = await analyzeTemporarySnapshot(active, undefined, check, userId);
  await check();
  const { error: rpcError } = await db.rpc("import_misaki_temporary_relationship_v2", { p_user_id: userId, p_request_id: requestId, p_processing_version: PROCESSING_VERSION, p_lease_token: token, p_source_revision: root.revision,
    ...Object.fromEntries(AXES.map(axis => [`p_${axis}`, snapshot.state[axis]])), p_relationship_status: snapshot.state.relationshipStatus ?? "none",
    p_engine_version: PROCESSING_VERSION, p_payload: snapshot });
  if (rpcError) throw new Error(`relationship_import_failed:${rpcError.code ?? ""}:${rpcError.message ?? ""}`);
}

export function pendingRelationshipGuide(root: RootState) {
  return root.relationshipCriticalPending || root.relationshipEngine?.pending.some(t => criticalCandidates(t.message).length)
    ? "【未解決の明示的関係イベント】直近の関係変更は検証待ち。成立・継続・復縁を断定せず、現在のユーザーの境界を優先してください。" : "";
}
