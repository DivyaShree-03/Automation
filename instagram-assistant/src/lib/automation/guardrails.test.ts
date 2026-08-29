import { describe, expect, it } from "vitest";
import { findHardEscalation, normalizeDecision } from "./guardrails";

const groundedReply = {
  action: "reply" as const,
  message: "It ships in two business days.",
  reason: "Supported by context",
  category: "normal" as const,
  grounded: true,
  confidence: 0.9,
  summary: "Shipping question",
};

describe("hard escalation rules", () => {
  it.each([
    ["Can I speak to a human?", "human_requested"],
    ["I need a refund", "refund"],
    ["This is unacceptable service", "complaint"],
    ["I have a privacy concern", "sensitive"],
  ])("escalates %s", (text, category) => {
    expect(findHardEscalation(text)?.category).toBe(category);
  });

  it("does not escalate a routine product question", () => {
    expect(findHardEscalation("What colors does this come in?")).toBeNull();
  });
});

describe("decision normalization", () => {
  it("keeps a grounded, confident reply", () => {
    expect(
      normalizeDecision(groundedReply, {
        clarificationCount: 0,
        confidenceThreshold: 0.7,
      }),
    ).toEqual(groundedReply);
  });

  it("asks one clarification for an unsupported first answer", () => {
    const result = normalizeDecision(
      { ...groundedReply, grounded: false, confidence: 0.2 },
      { clarificationCount: 0, confidenceThreshold: 0.7 },
    );
    expect(result.action).toBe("clarify");
    expect(result.message).toContain("more detail");
  });

  it("escalates repeated uncertainty after one clarification", () => {
    const result = normalizeDecision(
      { ...groundedReply, grounded: false, confidence: 0.2 },
      { clarificationCount: 1, confidenceThreshold: 0.7 },
    );
    expect(result.action).toBe("escalate");
    expect(result.category).toBe("repeated_uncertainty");
  });
});
