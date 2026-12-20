import { describe, expect, it } from "vitest";
import { resolveTriage } from "../src/core/resolver.js";
const modifiers = {
  isBilling: false,
  reconnectAttemptsExhausted: false,
  isVague: false,
  language: "en" as const,
  draftReply: "",
  internalNote: "",
};
describe("resolver", () => {
  it("routes exhausted reconnects to an agent", () =>
    expect(
      resolveTriage(["store_disconnected"], {
        ...modifiers,
        reconnectAttemptsExhausted: true,
      }).whoActs,
    ).toBe("agent"));
  it("prioritizes dev and safely falls back", () => {
    expect(resolveTriage(["platform_bug"], modifiers).whoActs).toBe("dev");
    expect(resolveTriage([], modifiers).issueTypeKey).toBe(
      "unclear_needs_info",
    );
  });
  it("documents T033 escalation and billing routing", () => {
    const escalated = resolveTriage(["store_disconnected"], {
      ...modifiers,
      reconnectAttemptsExhausted: true,
    });
    expect(escalated.whoActs).toBe("agent");
    expect(escalated.guideLinesUsed[0]).toContain(
      "do not resend reconnect steps",
    );
    const billing = resolveTriage([], { ...modifiers, isBilling: true });
    expect(billing.issueTypeKey).toBe("not_tech_billing");
    expect(billing.guideLinesUsed[0]).toContain("Billing team");
  });
  it("applies dev over agent over customer precedence", () => {
    expect(
      resolveTriage(["platform_bug", "store_disconnected"], {
        ...modifiers,
        reconnectAttemptsExhausted: true,
      }).whoActs,
    ).toBe("dev");
    expect(
      resolveTriage(["store_disconnected", "plan_limit"], {
        ...modifiers,
        reconnectAttemptsExhausted: true,
      }).whoActs,
    ).toBe("agent");
    expect(resolveTriage(["plan_limit"], modifiers).whoActs).toBe("customer");
  });
});
