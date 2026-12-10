import type {
  SupabaseClient,
} from "@supabase/supabase-js";

import {
  createFallbackPersonaPrompt,
  type PersonaChannel,
} from "./fallback-persona";

import {
  createRelationshipTimeGuide,
  type RelationshipTimeContext,
} from "../relationship-time";
import { createRelationshipEmotionGuide } from "../relationship-emotion";
import { createRelationshipActionGuide } from "../relationship-action";
import { createForgetJudge, maskForgetRows, type ForgetControl } from "../../supabase/functions/_shared/forget-control";

type PromptModuleRow = {
  module_key: string;
  content: string;
  sort_order: number;
  metadata:
    | Record<string, unknown>
    | null;
};

type PersonaCacheEntry = {
  expiresAt: number;
  versionCode: string;
  modules: PromptModuleRow[];
};

export type LoadedPersonaPrompt = {
  text: string;
  source:
    | "database"
    | "fallback";
  versionCode:
    | string
    | null;
};

const CACHE_TTL_MS =
  5 * 60 * 1000;

let globalCache:
  PersonaCacheEntry | null =
    null;

const modulesByVersion = new Map<string, PersonaCacheEntry>();

function moduleSupportsChannel(
  module: PromptModuleRow,
  channel: PersonaChannel
) {
  const channels =
    module.metadata?.channels;

  if (!Array.isArray(channels)) {
    return true;
  }

  return channels.some(
    (value) =>
      value === channel
  );
}

async function loadActiveGlobalModules(
  supabase: SupabaseClient,
  fresh = false,
) {
  const now = Date.now();

  if (
    !fresh && globalCache &&
    globalCache.expiresAt > now
  ) {
    return globalCache;
  }

  const {
    data: versions,
    error: versionError,
  } =
    await supabase
      .from(
        "misaki_persona_versions"
      )
      .select(
        "id, version_code"
      )
      .eq(
        "status",
        "active"
      )
      .order(
        "activated_at",
        {
          ascending: false,
          nullsFirst: false,
        }
      )
      .limit(1);

  if (versionError) {
    throw versionError;
  }

  const version = versions?.[0];
  if (!version) throw new Error("No active Misaki persona version");

  globalCache = await loadVersionModules(supabase, version, now);
  return globalCache;
}

async function loadPinnedGlobalModules(supabase: SupabaseClient, versionCode: string) {
  const now = Date.now();
  const cached = modulesByVersion.get(versionCode);
  if (cached && cached.expiresAt > now) return cached;

  const { data, error } = await supabase
    .from("misaki_persona_versions")
    .select("id, version_code")
    .eq("version_code", versionCode)
    .limit(1);
  if (error) throw error;
  if (!data?.[0]) {
    console.warn("PERSONA PIN VERSION MISSING");
    return loadActiveGlobalModules(supabase, true);
  }
  return loadVersionModules(supabase, data[0], now);
}

async function loadVersionModules(
  supabase: SupabaseClient,
  version: { id: string; version_code: string },
  now: number,
) {
  const cached = modulesByVersion.get(version.version_code);
  if (cached && cached.expiresAt > now) return cached;
  const {
    data: modules,
    error: modulesError,
  } =
    await supabase
      .from(
        "misaki_prompt_modules"
      )
      .select(
        "module_key, content, sort_order, metadata"
      )
      .eq(
        "version_id",
        version.id
      )
      .order(
        "sort_order",
        {
          ascending: true,
        }
      );

  if (modulesError) {
    throw modulesError;
  }

  const entry:
    PersonaCacheEntry = {
    expiresAt:
      now + CACHE_TTL_MS,
    versionCode:
      version.version_code,
    modules:
      (modules ?? []) as
        PromptModuleRow[],
  };

  for (const [code, cached] of modulesByVersion) {
    if (cached.expiresAt <= now) modulesByVersion.delete(code);
  }
  modulesByVersion.set(version.version_code, entry);

  return entry;
}

async function loadUserRelationshipTraits(
  supabase: SupabaseClient,
  userId: string,
  controls: ForgetControl[] = []
) {
  const {
    data,
    error,
  } =
    await supabase
      .from(
        "misaki_user_relationship_traits"
      )
      .select(
        "trait_key, content, strength"
      )
      .eq(
        "user_id",
        userId
      )
      .order(
        "strength",
        {
          ascending: false,
        }
      )
      .limit(20);

  if (error) {
    throw error;
  }

  if (
    !data ||
    data.length === 0
  ) {
    return "";
  }

  const filtered = await maskForgetRows(data.map(trait => ({ ...trait, text: trait.content })), controls, createForgetJudge(process.env.GEMINI_API_KEY!), "derived");
  return `
【このユーザーとの関係で育った特徴】

${filtered
  .map(
    (trait) =>
      `・${trait.text}`
  )
  .join("\n")}

これはこのユーザーとの関係だけに使ってください。
他のユーザーや美咲全体の固定人格へ広げないでください。
`.trim();
}

function createRelationshipContinuityGuide(
  context: RelationshipTimeContext | null
) {
  try {
    return [
      createRelationshipTimeGuide(context),
      createRelationshipEmotionGuide(context),
      createRelationshipActionGuide(context),
    ]
      .filter(Boolean)
      .join("\n\n");
  } catch (error) {
    console.error(
      "RELATIONSHIP CONTINUITY GUIDE FALLBACK:",
      "PERSONA_CONTEXT_UNAVAILABLE"
    );

    return "";
  }
}

function renderPersonaModules(modules: PromptModuleRow[], channel: PersonaChannel) {
  return modules
    .filter(module => moduleSupportsChannel(module, channel))
    .map(module => module.content.trim())
    .filter(Boolean)
    .join("\n\n");
}

export async function loadGlobalPersonaForEvaluation(
  database: SupabaseClient,
  versionCode: string,
  channel: PersonaChannel,
): Promise<string | null> {
  const persona = await loadPinnedGlobalModules(database, versionCode);
  if (!persona || persona.versionCode !== versionCode) return null;
  return renderPersonaModules(persona.modules, channel) || null;
}

export async function loadPersonaPrompt(
  supabase: SupabaseClient,
  userId: string,
  channel: PersonaChannel,
  relationshipTimeContext: RelationshipTimeContext | null = null,
  forgetControls: ForgetControl[] = [],
  session?: { database: SupabaseClient; versionCode: string | null },
): Promise<LoadedPersonaPrompt> {
  try {
    const [
      active,
      userTraits,
      relationshipContinuityGuide,
    ] =
      await Promise.all([
        session?.versionCode
          ? loadPinnedGlobalModules(session.database, session.versionCode)
          : loadActiveGlobalModules(session?.database ?? supabase, Boolean(session)),
        loadUserRelationshipTraits(
          supabase,
          userId,
          forgetControls
        ),
        Promise.resolve(
          createRelationshipContinuityGuide(
            relationshipTimeContext
          )
        ),
      ]);

    const globalText = renderPersonaModules(active.modules, channel);

    if (!globalText) {
      throw new Error(
        "Active persona has no usable prompt modules"
      );
    }

    return {
      text:
        [
          globalText,
          userTraits,
          relationshipContinuityGuide,
        ]
          .filter(Boolean)
          .join("\n\n"),
      source: "database",
      versionCode:
        active.versionCode,
    };
  } catch (error) {
    console.error(
      "PERSONA DB FALLBACK:",
      "PERSONA_CONTEXT_UNAVAILABLE"
    );

    return {
      text:
        createFallbackPersonaPrompt(
          channel
        ),
      source: "fallback",
      versionCode: null,
    };
  }
}

export function clearPersonaPromptCache() {
  globalCache = null;
  modulesByVersion.clear();
}
