import { describe, expect, it } from "vitest";
import { assistantDecisionSchema } from "./client";

describe("assistant decision schema", () => {
  it("accepts a complete grounded reply", () => {
    expect(
      assistantDecisionSchema.parse({
        action: "reply",
        message: "The blue version is available.",
        reason: "Availability is stated in product context.",
        category: "normal",
        grounded: true,
        confidence: 0.92,
        summary: "Availability question",
      }).action,
    ).toBe("reply");
  });

  it("rejects a reply without customer-facing text", () => {
    expect(() =>
      assistantDecisionSchema.parse({
        action: "reply",
        message: "",
        reason: "Missing text",
        category: "normal",
        grounded: true,
        confidence: 0.9,
        summary: "",
      }),
    ).toThrow();
  });

  it("rejects confidence outside zero to one", () => {
    expect(() =>
      assistantDecisionSchema.parse({
        action: "escalate",
        message: "",
        reason: "Unsafe confidence",
        category: "unsupported",
        grounded: false,
        confidence: 2,
        summary: "",
      }),
    ).toThrow();
  });
});
