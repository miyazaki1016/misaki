import type { createServerSupabase } from "./canonical-state.ts";
import type { BatchRepository, StoredBatch } from "./voice-comparison-store.ts";
type ServerClient = ReturnType<typeof createServerSupabase>;

/** Server-only adapter. Call only after owner auth; does not initialize or reset a batch. */
export function createVoiceBatchRepository(client: ServerClient): BatchRepository {
  return {
    async read() {
      const {data,error}=await client.from("misaki_voice_comparison_state").select("revision,state").eq("id",1).single();
      if(error || !data || !Number.isSafeInteger(data.revision) || data.state?.revision!==data.revision)
        throw Error("voice_batch_state_unavailable");
      return data.state as StoredBatch;
    },
    async compareAndSet(expectedRevision,next) {
      if(next.revision!==expectedRevision+1)throw Error("invalid_revision");
      const {data,error}=await client.from("misaki_voice_comparison_state")
        .update({revision:next.revision,state:next}).eq("id",1).eq("revision",expectedRevision).select("id");
      if(error)throw Error("voice_batch_state_write_failed");
      return Array.isArray(data)&&data.length===1;
    },
  };
}
