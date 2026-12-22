import { anonymousCheckpointState, anonymousInferenceState, type MemoryTimes } from "../supabase/functions/_shared/anonymous-memory-expiry";
import { TemporaryStateUnavailableError } from "./temporary-state-error";
import { createClient } from "@supabase/supabase-js";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { engineEnabled, canonicalActingState, type Snapshot } from "./relationship-engine-v1";
import { createLegacyRelationshipActingState, type RelationshipActingState } from "./relationship-acting-guide";
import { criticalCandidates } from "./relationship-analyzer-v1";
import { openForgetControls, sealForgetControls, validateControls, type ForgetControl } from "../supabase/functions/_shared/forget-control";

export type RootState = {
  forgetControls?: ForgetControl[];
  history?: unknown[];
  memory: string[];
  memoryTimes?: MemoryTimes;
  todayMemoryTimes?: MemoryTimes;
  todayMemory: { date: string; items: string[] };
  relationshipPoints: number;
  relationshipEvidenceAt?: number;
  updatedAt?: string | null;
  temporaryRevision?: string | null;
  personaVersionCode?: string | null;
  personaLastTurnAt?: number;
  relationshipEngine?: Snapshot;
  relationshipActingState?: RelationshipActingState;
  relationshipCriticalPending?: boolean;
  relationshipImportPending?: boolean;
  temporaryRelationship?: {
    emotionPrimary: string;
    emotionIntensity: number;
    actionState: string;
    lastInteractionAt: string | null;
    signals: Array<{ name: string; strength: number; confidence: number }>;
    events?: Array<{
      event_type: "emotion_action_v2_after_chat";
      created_at: string;
      metadata: { signal_summary: Array<{ name: string; strength: number; confidence: number }> };
    }>;
  } | null;
};

export function createServerSupabase() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Canonical state server credentials missing");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://tzozajnwznxqgxnjikoy.supabase.co", key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function encryptionKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Temporary state server credentials missing");
  return createHash("sha256").update(`misaki-temporary-state-v1:${key}`).digest();
}

export function sealTemporaryState(state: RootState, requestId: string, result?: Record<string, unknown>) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const payload = Buffer.from(JSON.stringify({ state, requestId, result, expires: Date.now() + 24 * 60 * 60 * 1000 }));
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

// Anonymous state is a server-authenticated, temporary browser-session token.
// It is not a permanent account state and clients cannot choose its points/memory.
// Do not bind to the anonymous auth ID: Safari's transient auth recovery replaces
// that ID while preserving this live browser session. Permanent accounts ignore it.
function inspectTemporaryState(token: unknown): { state: RootState; requestId: string; result?: Record<string, unknown>; expires: number } | null {
  if (typeof token !== "string" || token.length > 512_000) return null;
  try {
    const buffer = Buffer.from(token, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), buffer.subarray(0, 12));
    decipher.setAuthTag(buffer.subarray(12, 28));
    const parsed = JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString());
    if (!Number.isFinite(parsed.expires)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function openTemporaryState(token: unknown): { state: RootState; requestId: string; result?: Record<string, unknown> } | null {
  const parsed = inspectTemporaryState(token);
  return parsed && parsed.expires > Date.now() ? parsed : null;
}

export async function loadCanonicalState(userId: string, purpose: "conversation" | "history" = "conversation"): Promise<RootState & { history: unknown[] }> {
  const db = createServerSupabase();
  let relationshipImportPending = false;
  if (purpose === "conversation" && engineEnabled()) {
    // Read path never starts permanent Relationship work without ownership.
    // The post-save worker imports the frozen anonymous trajectory under its lease.
    const [imported, temporary] = await Promise.all([
      db.from("misaki_relationship_temporary_v1_imports").select("user_id").eq("user_id", userId).maybeSingle(),
      db.from("misaki_temporary_roots").select("token").eq("user_id", userId).maybeSingle(),
    ]);
    relationshipImportPending = !!imported.error || !!temporary.error || (!imported.data && !!openTemporaryState(temporary.data?.token)?.state.relationshipEngine);
  }
  const [relationship, conversation] = await Promise.all([
    db.from("misaki_relationship_state").select(purpose === "history" ? "intimacy_points" : "*").eq("user_id", userId).maybeSingle(),
    db.from("misaki_user_conversation_state").select("history,memory,today_memory,updated_at").eq("user_id", userId).maybeSingle(),
  ]);
  if (relationship.error || conversation.error) throw new Error("Canonical state read failed");
  const visibleState = {
    relationshipPoints: relationship.data?.intimacy_points ?? 0,
    history: conversation.data?.history ?? [],
    memory: conversation.data?.memory ?? [],
    todayMemory: conversation.data?.today_memory ?? { date: "", items: [] },
    updatedAt: conversation.data?.updated_at ?? null,
  };
  // The history response exposes only the saved snapshot, not inference state.
  if (purpose === "history") return visibleState;

  const forgetControls = await loadForgetControls(userId);
  let relationshipCriticalPending = relationshipImportPending;
  if (engineEnabled()) {
    const { data, error } = await db.from("misaki_relationship_critical_pending").select("request_id").eq("user_id", userId).in("status", ["pending", "processing", "failed"]);
    relationshipCriticalPending ||= !!error || !!data?.length;
    // Bridge the interval after chat commit but before the after() worker creates pending rows.
    const { data: recent, error: recentError } = await db.from("misaki_relationship_events").select("request_id,metadata")
      .eq("user_id", userId).eq("event_type", "chat_turn_completed").order("id", { ascending: false }).limit(3);
    const { data: processed, error: processedError } = await db.from("misaki_relationship_processing").select("request_id")
      .eq("user_id", userId).eq("processing_version", "relationship-v1.1").eq("status", "applied");
    relationshipCriticalPending ||= !!recentError || !!processedError || !!recent?.some(t =>
      typeof t.metadata?.message === "string" && criticalCandidates(t.metadata.message).length && !processed?.some(p => p.request_id === t.request_id));
  }
  return {
    ...visibleState,
    forgetControls,
    relationshipActingState: engineEnabled() && relationship.data ? canonicalActingState(relationship.data,
      createLegacyRelationshipActingState(relationship.data.intimacy_points).intimacyStage) : undefined,
    relationshipCriticalPending, relationshipImportPending,
  };
}

export async function loadForgetControls(userId: string): Promise<ForgetControl[]> {
  const { data, error } = await createServerSupabase().from("misaki_forget_controls").select("payload").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Forget control read failed");
  return data ? openForgetControls(data.payload, process.env.SUPABASE_SERVICE_ROLE_KEY!, userId) : [];
}

export function forgetControlPayload(userId: string, controls: ForgetControl[] = []) {
  return sealForgetControls(validateControls(controls), process.env.SUPABASE_SERVICE_ROLE_KEY!, userId);
}

export async function loadTemporaryRoot(userId: string, token: unknown): Promise<RootState> {
  const temporary = openTemporaryState(token);
  if (token && !temporary) {
    const inspected = inspectTemporaryState(token);
    throw new TemporaryStateUnavailableError(inspected ? "expired" : "unverifiable");
  }
  const { data: root, error: rootError } = await createServerSupabase().from("misaki_temporary_roots")
    .select("token,revision,expires_at").eq("user_id", userId).maybeSingle();
  if (rootError) throw new Error("Temporary root read failed");
  if (root) {
    const verified = inspectTemporaryState(root.token);
    const expires = Date.parse(root.expires_at);
    if (!verified || !Number.isFinite(expires)) throw new TemporaryStateUnavailableError("unverifiable");
    if (verified.expires <= Date.now() || expires <= Date.now()) throw new TemporaryStateUnavailableError("expired");
    return { ...verified.state, temporaryRevision: root.revision };
  }
  const { data: expired, error: expiryError } = await createServerSupabase()
    .from("misaki_expired_temporary_root_users").select("user_id").eq("user_id", userId).maybeSingle();
  if (expiryError) throw new Error("Temporary root expiry marker read failed");
  if (expired) throw new TemporaryStateUnavailableError("expired");
  // A valid bearer state can seed a replacement Safari anonymous auth ID.
  // Once this ID has a server root, browser snapshots cannot overwrite it.
  if (temporary) return { ...temporary.state, temporaryRevision: null };
  // Only an explicit email checkpoint is eligible for fresh-tab restoration.
  // Ordinary anonymous chat creates no plaintext permanent conversation root.
  const { data, error } = await createServerSupabase().from("misaki_relationship_events")
    .select("id").eq("user_id", userId).eq("event_type", "email_save_checkpoint").maybeSingle();
  if (error) throw new Error("Temporary checkpoint read failed");
  return data ? loadCanonicalState(userId) : { history: [], memory: [], todayMemory: { date: "", items: [] }, relationshipPoints: 0 };
}

export async function loadCompletedTurn(userId: string, requestId: string, message: string) {
  const { data, error } = await createServerSupabase().from("misaki_relationship_events")
    .select("metadata").eq("user_id", userId).eq("request_id", requestId)
    .eq("event_type", "chat_turn_completed").maybeSingle();
  if (error) throw new Error("Completed turn read failed");
  if (!data) return null;
  if (data.metadata.message !== message) throw new Error("Request ID reused for another message");
  return data.metadata.result as Record<string, unknown>;
}

export async function completeCanonicalTurn(userId: string, requestId: string, message: string,
  userMessageAt: string, result: Record<string, unknown>, emotionInput?: unknown) {
  const { forgetControls, ...publicResult } = result;
  const { data, error } = await createServerSupabase().rpc(emotionInput ? "complete_misaki_chat_turn_with_emotion" : "complete_misaki_chat_turn", {
    ...(emotionInput ? { p_emotion_input: emotionInput } : {}),
    p_user_id: userId, p_request_id: requestId, p_message: message,
    p_user_message_at: userMessageAt, p_result: { ...publicResult, forgetControlPayload: await forgetControlPayload(userId, (forgetControls ?? []) as ForgetControl[]) },
  });
  if (error || !data) throw new Error("Canonical turn commit failed");
  return data as Record<string, unknown>;
}

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }

function temporaryResponse(token: string, message: string) {
  const temporary = openTemporaryState(token);
  if (!temporary?.result || temporary.result.originalMessage !== message) throw new Error("Temporary replay unavailable");
  const { originalMessage, ...result } = temporary.result;
  const active = anonymousInferenceState(temporary.state, Date.now());
  return { ...result, memory: active.memory, misakiTodayMemory: active.todayMemory, relationshipPoints: active.relationshipPoints, temporaryState: token };
}

export async function loadCompletedTemporaryTurn(userId: string, requestId: string, message: string, parent: unknown) {
  const { data, error } = await createServerSupabase().from("daily_message_requests")
    .select("completed_at,temporary_result,message_hash,parent_hash")
    .eq("user_id", userId).eq("request_id", requestId).maybeSingle();
  if (error) throw new Error("Temporary receipt read failed");
  if (!data?.completed_at) return null;
  if (data.message_hash !== digest(message) || data.parent_hash !== digest(typeof parent === "string" ? parent : "")) {
    throw new Error("Request ID reused for another temporary turn");
  }
  return temporaryResponse(data.temporary_result, message);
}

// Only server-authenticated content is compared. A changed generation number
// alone is not a changed conversation: explicit history load renews its expiry.
// Exclude only the DB CAS revision, not relationship state, forget controls,
// history, evidence timestamps, or persona pin.
export function temporaryRootContentFingerprint(state: RootState) {
  const { temporaryRevision, ...content } = state;
  return digest(JSON.stringify(content));
}

export async function fenceTemporaryTurn(userId: string, requestId: string) {
  const { data, error } = await createServerSupabase().rpc("fence_misaki_temporary_turn", {
    p_user_id: userId, p_request_id: requestId,
  });
  if (error || data !== true) throw new Error("Temporary turn fence failed");
}

export async function completeTemporaryTurn(userId: string, requestId: string, message: string, parent: unknown,
  token: string, revision: string | null = null, baseFingerprint: string | null = null) {
  const verified = openTemporaryState(token);
  if (!verified) throw new Error("Temporary commit state invalid");
  const db = createServerSupabase();
  const commit = async (expectedRevision: string | null) => db.rpc("complete_misaki_temporary_turn", {
    p_user_id: userId, p_request_id: requestId, p_message_hash: digest(message),
    p_parent_hash: digest(typeof parent === "string" ? parent : ""), p_token: token,
    p_expected_revision: expectedRevision, p_state: { ...anonymousCheckpointState(verified.state, Date.now()), forgetControlPayload: await forgetControlPayload(userId, verified.state.forgetControls ?? []) },
  });
  let { data, error } = await commit(revision);
  // Retry once only for the explicit CAS rejection, with a live root whose
  // complete semantic snapshot matches the input used for this generation.
  // Reuse the same request, parent and sealed result; never regenerate or
  // return an uncommitted reply. A second conflict still fails/refunds.
  if (error?.code === "P0001" && error.message === "temporary state changed" && revision && baseFingerprint) {
    const current = await loadTemporaryRoot(userId, parent);
    if (current.temporaryRevision && current.temporaryRevision !== revision &&
        temporaryRootContentFingerprint(current) === baseFingerprint) {
      ({ data, error } = await commit(current.temporaryRevision));
    }
  }
  if (error || typeof data !== "string") {
    if (error) console.error("TEMPORARY RECEIPT COMMIT ERROR", { code: "STATE_COMMIT_FAILED" });
    throw new Error("Temporary receipt commit failed");
  }
  return temporaryResponse(data, message);
}

// Background analysis is not allowed to invalidate an in-flight reply.
// The DB checks the durable receipt and serializes with the turn fence.
export async function editTemporaryRootWhenIdle(userId: string, state: RootState) {
  const token = sealTemporaryState(state, "relationship-analysis");
  const { data, error } = await createServerSupabase().rpc("write_misaki_temporary_root_when_idle", {
    p_user_id: userId, p_token: token,
    p_state: { ...anonymousCheckpointState(state, Date.now()), forgetControlPayload: await forgetControlPayload(userId, state.forgetControls ?? []) },
    p_expected_revision: state.temporaryRevision ?? null,
  });
  if (error || typeof data !== "boolean") throw new Error("Temporary analysis commit failed");
  return data;
}

export async function editTemporaryRoot(userId: string, state: RootState, purpose = "edit") {
  const token = sealTemporaryState(state, purpose);
  const { error } = await createServerSupabase().rpc("write_misaki_temporary_root", {
    p_user_id: userId, p_token: token, p_state: { ...anonymousCheckpointState(state, Date.now()), forgetControlPayload: await forgetControlPayload(userId, state.forgetControls ?? []) }, p_expected_revision: state.temporaryRevision ?? null,
  });
  if (error) throw new Error("Temporary edit commit failed");
  return token;
}
