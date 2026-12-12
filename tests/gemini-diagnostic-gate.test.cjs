const { test } = require("node:test");
const assert = require("node:assert/strict");
const start = Date.parse("2026-12-11T10:00:00Z");
const now = start + 8 * 3600000 + 23 * 60000;
const row = (id, t, status = "completed", conclusion = "success") => ({
  id, run_number: id, created_at: new Date(t).toISOString(),
  run_started_at: new Date(t).toISOString(), updated_at: new Date(t).toISOString(),
  status, conclusion
});
const current = row(100, now, "in_progress", null);
const run = async (prior, overrides = {}) => {
  const { decide } = await import("../scripts/gemini-diagnostic-gate.mjs");
  return decide({runs:[current,...prior], totalCount:prior.length+1,start,now,runId:"100",runNumber:100,...overrides});
};
test("first run and following hour allowed", async () => {
  assert.equal(await run([]),"run");
  assert.equal(await run([row(1,now-3600000)]),"run");
});
test("same slot and prior delayed finish block", async () => {
  assert.equal(await run([row(1,now-60000)]),"hourly slot already used");
  const delayed = row(2,now-3600000);
  delayed.updated_at = new Date(now-60000).toISOString();
  assert.equal(await run([delayed]),"hourly slot already used");
});
test("429 failure, cancellation, incomplete run halt", async () => {
  for (const r of [row(1,now-3600000,"completed","failure"),row(1,now-3600000,"completed","cancelled"),row(1,now-3600000,"queued",null)])
    assert.equal(await run([r]),"prior failure or unfinished run");
});
test("newer queued run does not block older run", async () => {
  assert.equal(await run([row(101,now,"queued",null)]),"run");
});
test("window, count and missing history fail safely", async () => {
  assert.equal(await run([], {now:start+72*3600000}),"outside approved window");
  assert.equal(await run(Array.from({length:72},(_,i)=>row(i+1,start))),"run limit reached");
  await assert.rejects(run([], {totalCount:2}), /Incomplete/);
  await assert.rejects(run([], {runId:"999"}), /absent/);
});
test("Cloudflare worker only dispatches within window; no Gemini calls", async () => {
  const { default: worker } = await import("../scripts/cloudflare-diagnostic/worker.mjs");
  const originalFetch = global.fetch, originalNow=Date.now;
  const calls=[];
  try {
    Date.now=()=>now;
    global.fetch=async (...args)=>{calls.push(args);return {ok:true};};
    const env={DIAGNOSTIC_START_UTC:new Date(start).toISOString(),GITHUB_DISPATCH_TOKEN:"fake"};
    await worker.scheduled({scheduledTime:now},env);
    assert.equal(calls.length,1);
    assert.match(calls[0][0], /^https:\/\/api\.github\.com\/repos\/miyazaki1016\/misaki\/actions\/workflows\//);
    assert.deepEqual(JSON.parse(calls[0][1].body),{ref:"main",inputs:{live_probe:"true"}});
    Date.now=()=>start+72*3600000;
    await worker.scheduled({scheduledTime:now},env);
    assert.equal(calls.length,1);
  } finally { global.fetch=originalFetch; Date.now=originalNow; }
});
