import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
test("batch execution is owner-only, default-disabled and has no request-body input",()=>{
 const s=readFileSync(new URL("../app/api/internal/voice-comparison-batch/route.ts",import.meta.url),"utf8");
 assert.match(s,/data\.user\.id===owner/);assert.match(s,/MISAKI_VOICE_BATCH_ENABLED!=="1"/);
 assert.doesNotMatch(s,/request\.json\(/);assert.match(s,/Cache-Control":"no-store"/);
});
