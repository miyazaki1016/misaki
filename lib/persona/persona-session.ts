import type { SupabaseClient } from "@supabase/supabase-js";

const PERSONA_SESSION_IDLE_MS = 3 * 60 * 60 * 1000;

export function activeTemporaryPersonaVersion(
  state: { personaVersionCode?: string | null; personaLastTurnAt?: number },
  now: number,
) {
  const lastTurn = state.personaLastTurnAt;
  return typeof lastTurn === "number" && lastTurn <= now && now - lastTurn < PERSONA_SESSION_IDLE_MS
    ? state.personaVersionCode ?? null
    : null;
}

export async function pinPermanentPersona(database: SupabaseClient, userId: string): Promise<{
  versionCode: string | null;
  createdRootRevision?: string;
}> {
  try {
    const { data, error } = await database.rpc("pin_misaki_chat_persona", { p_user_id: userId });
    if (error) throw error;
    return {
      versionCode: typeof data?.versionCode === "string" ? data.versionCode : null,
      createdRootRevision: typeof data?.createdRootRevision === "string" ? data.createdRootRevision : undefined,
    };
  } catch {
    console.warn("PERSONA SESSION PIN UNAVAILABLE");
    return { versionCode: null };
  }
}
