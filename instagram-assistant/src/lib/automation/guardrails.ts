import type { AssistantDecision } from "@/lib/openrouter/client";

export type HardEscalation = Pick<
  AssistantDecision,
  "category" | "reason" | "summary"
>;

const rules: Array<{
  category: HardEscalation["category"];
  pattern: RegExp;
  reason: string;
}> = [
  {
    category: "human_requested",
    pattern: /\b(human|person|agent|representative|manager|someone real|talk to support)\b/i,
    reason: "The customer explicitly requested a person.",
  },
  {
    category: "refund",
    pattern: /\b(refund|chargeback|money back|cancel (?:my )?order)\b/i,
    reason: "Refund or cancellation requests require a person.",
  },
  {
    category: "complaint",
    pattern: /\b(complaint|scam|fraud|terrible service|angry|furious|unacceptable)\b/i,
    reason: "The message contains a complaint or strong dissatisfaction.",
  },
  {
    category: "sensitive",
    pattern: /\b(lawyer|legal action|police|injury|unsafe|medical|password|credit card|privacy|personal data)\b/i,
    reason: "The message contains a legal, safety, privacy, or sensitive-account issue.",
  },
];

export function findHardEscalation(text: string): HardEscalation | null {
  const match = rules.find((rule) => rule.pattern.test(text));
  if (!match) return null;
  return {
    category: match.category,
    reason: match.reason,
    summary: text.slice(0, 500),
  };
}

export function normalizeDecision(
  decision: AssistantDecision,
  input: { clarificationCount: number; confidenceThreshold: number },
): AssistantDecision {
  const unsupported = !decision.grounded || decision.confidence < input.confidenceThreshold;

  if (decision.action === "escalate") return decision;

  if (unsupported && input.clarificationCount > 0) {
    return {
      ...decision,
      action: "escalate",
      message: "",
      category: "repeated_uncertainty",
      reason: "The answer remains unsupported after one clarification.",
      grounded: false,
      summary: decision.summary || decision.reason,
    };
  }

  if (unsupported || decision.action === "clarify") {
    return {
      ...decision,
      action: "clarify",
      message:
        decision.action === "clarify" && decision.message
          ? decision.message
          : "Could you share a little more detail so I can help accurately?",
      category: "unsupported",
      grounded: false,
    };
  }

  return decision;
}
