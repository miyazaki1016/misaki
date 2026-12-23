import test from "node:test";
import assert from "node:assert/strict";
import { deriveRelationshipPatterns, deriveRelationshipStory, loadRelationshipHistory } from "../lib/relationship-patterns.ts";

const event = (created_at: string, signals: Array<{name:string;strength:number;confidence:number}>) => ({
  event_type: "emotion_action_v2_after_chat",
  created_at,
  metadata: { signal_summary: signals },
});
const s = (name:string, strength:number, confidence=1) => ({ name, strength, confidence });

test("anonymous-compatible compact trajectory keeps unresolved hurt", () => {
  const events = [event("2026-09-25T00:00:00Z", [s("hurtful", .8)])];
  const story = deriveRelationshipStory(events);
  assert.equal(story.repairStage, "hurt");
  assert.equal(story.meaning, "unresolved_hurt");
  assert.ok(story.unresolvedHurt > 0);
});

test("repair words alone do not falsely complete reconciliation", () => {
  const events = [
    event("2026-09-25T00:00:00Z", [s("hurtful", .8)]),
    event("2026-09-25T01:00:00Z", [s("repair", .7)]),
  ];
  const story = deriveRelationshipStory(events);
  assert.equal(story.repairStage, "repair_attempted");
  assert.equal(story.meaning, "repair_in_progress");
  assert.ok(story.unresolvedHurt > .2);
});

test("repair followed by demonstrated care can become repaired history", () => {
  const events = [
    event("2026-09-25T00:00:00Z", [s("hurtful", .6)]),
    event("2026-09-25T01:00:00Z", [s("repair", .9)]),
    event("2026-09-25T02:00:00Z", [s("care", .9), s("trust", .7)]),
  ];
  const story = deriveRelationshipStory(events);
  const patterns = deriveRelationshipPatterns(events);
  assert.equal(story.repairStage, "rebuilding");
  assert.equal(story.meaning, "repair_demonstrated");
  assert.equal(story.unresolvedHurt, 0);
  assert.ok(patterns.reliableRepair > 0);
  assert.ok(patterns.sustainedCare > 0);
});

test("repeated harm remains visible as a pattern instead of being erased by time ordering", (t) => {
  // The fixture concerns recent harm, not its decay over months of wall-clock time.
  t.mock.method(Date, "now", () => Date.parse("2026-09-25T02:00:00Z"));
  const events = [
    event("2026-09-24T00:00:00Z", [s("hurtful", .7)]),
    event("2026-09-25T00:00:00Z", [s("hurtful", .7)]),
  ];
  const story = deriveRelationshipStory(events);
  const patterns = deriveRelationshipPatterns(events);
  assert.equal(story.meaning, "repeated_harm");
  assert.ok(patterns.repeatedHarm > 1);
});


test("permanent history reads both native v2 and migrated anonymous relationship events", async () => {
  let selectedTypes: string[] = [];
  const rows = [
    event("2026-09-25T00:00:00Z", [s("hurtful", .8)]),
    { ...event("2026-09-25T01:00:00Z", [s("repair", .8)]), event_type: "temporary_relationship_checkpoint" },
  ];
  const query: any = {
    select() { return this; },
    in(_column: string, values: string[]) { selectedTypes = values; return this; },
    order() { return this; },
    limit() { return Promise.resolve({ data: rows, error: null }); },
  };
  const result = await loadRelationshipHistory({ from: () => query } as any, false);
  assert.deepEqual(selectedTypes, ["emotion_action_v2_after_chat", "temporary_relationship_checkpoint"]);
  assert.equal(result.story.repairStage, "repair_attempted");
});
