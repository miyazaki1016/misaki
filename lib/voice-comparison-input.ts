import { scenarios, relevantTerms, actingGuide, type Fixture } from "./voice-comparison-fixtures.ts";
import { buildChatReplyPrompt } from "./chat-reply-prompt.ts";
import { createRelationshipSignalGuide } from "./relationship-signal.ts";
import { deduplicateGroqVoiceHistory, expandGroqVoiceFixture, selectGroqVoiceRelevantHistory } from "./groq-voice-load-fixture.ts";
import type { ComparisonInput } from "./voice-comparison-provider.ts";

export type VoicePrompt = "standard" | "compact" | "deduplicated" | "relevant";
export type VoiceLoad = "short" | "long" | "diverse";
export function buildVoiceComparisonInput(persona: string, scenarioName: keyof typeof scenarios, prompt: VoicePrompt, load: VoiceLoad) {
  const scenario: Fixture = scenarios[scenarioName as keyof typeof scenarios];
  const longHistory = load !== "short";
  const fixture = longHistory ? expandGroqVoiceFixture(scenario.history, scenario.memory, load === "diverse") : scenario;
  let history = fixture.history;
  if (longHistory && prompt === "deduplicated") {
    history = deduplicateGroqVoiceHistory(history, scenario.history.length);
  }
  if (longHistory && prompt === "relevant") {
    history = selectGroqVoiceRelevantHistory(
      history, scenario.history.length, relevantTerms[scenarioName as keyof typeof scenarios],
    );
  }
  const input: ComparisonInput = {
      systemInstruction: buildChatReplyPrompt({
        personaPrompt: persona,
        compact: prompt !== "standard",
        safeCurrentTime: "2026-12-10 14:50 JST",
        currentDate: "2026-12-10",
        relationshipActingGuide: actingGuide,
        relationshipTimeGuide: scenarioName === "reunion" ? scenario.context : undefined,
        relationshipSignalGuide: createRelationshipSignalGuide(),
        activityGroundingGuide: scenarioName === "action" || scenarioName === "difficult"
          ? scenario.context : undefined,
        memoryText: fixture.memory,
      }),
      contents: history.map((text, index) => ({
        role: index % 2 === 0 ? "user" : "model",
        parts: [{ text }],
      })),
      userText: scenario.text,
  };
  return { input, historyCount: history.length, fixtureVersion: load === "diverse" ? "structured-diverse-v1" : longHistory ? "structured-long-v1" : "structured-v1" };
}
