import { test } from "node:test";
import assert from "node:assert/strict";
import { hasSavedReply, isPendingReply, recoverWithBoundedChecks } from "../lib/pending-reply-recovery.ts";
const pending = { requestId: "ab9289d2-80b2-458a-b989-cc0640ef0a1e", owner: "account-a", message: "こんにちは", temporaryState: null };
const user = { role: "user", requestId: pending.requestId, text: pending.message };
const reply = { role: "misaki", requestId: pending.requestId, text: "こんにちは！" };
test("a user-only optimistic turn, wrong message, mismatched reply and duplicates do not clear pending", () => {
  assert.equal(isPendingReply(pending), true);
  assert.equal(isPendingReply({ ...pending, owner: "" }), false);
  assert.equal(isPendingReply({ ...pending, requestId: "bad" }), false);
  assert.equal(hasSavedReply([user], pending), false);
  assert.equal(hasSavedReply([{ ...user, text: "different" }, reply], pending), false);
  assert.equal(hasSavedReply([user, reply], pending, "different"), false);
  assert.equal(hasSavedReply([user, reply, reply], pending), false);
  assert.equal(hasSavedReply([user, reply], pending, reply.text), true);
});
test("truncated JSON and pending receipt recover only on a bounded read check", async () => {
  let checks = 0; const delays: number[] = [];
  const result = await recoverWithBoundedChecks(async () => {
    if (++checks === 1) throw new SyntaxError("truncated");
    return checks === 3 ? [user, reply] : null;
  }, () => true, async ms => { delays.push(ms); });
  assert.deepEqual(result, [user, reply]); assert.equal(checks, 3);
  assert.deepEqual(delays, [2000, 10000]);
});
test("no receipt after three checks leaves the pending marker unresolved", async () => {
  let checks = 0;
  assert.equal(await recoverWithBoundedChecks(async () => { checks++; return null; }, () => true, async () => {}), null);
  assert.equal(checks, 3);
});
test("owner or pending changes while awaiting an answer discard it", async () => {
  let current = true, checks = 0;
  assert.equal(await recoverWithBoundedChecks(async () => { checks++; current = false; return [user, reply]; }, () => current, async () => {}), null);
  assert.equal(checks, 1);
});

test("read-only checks survive a burst of transport errors lasting ten seconds without extra calls", async () => {
  let elapsed=0;
  const attempts: number[]=[];
  const result = await recoverWithBoundedChecks(async () => {
    attempts.push(elapsed);
    if (elapsed < 10_000) throw new Error("socket closed");
    return [user, reply];
  }, () => true, async ms => { elapsed += ms; });
  assert.deepEqual(attempts, [0, 2000, 12000]);
  assert.deepEqual(result, [user, reply]);
});
test("pending changed during cooldown stops before later recovery attempts", async () => {
  let checks=0; let current=true;
  assert.equal(await recoverWithBoundedChecks(async () => { checks++; throw Error("network"); },
    () => current, async () => { current=false; }), null);
  assert.equal(checks,1);
});
