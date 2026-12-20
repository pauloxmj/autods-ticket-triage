import { describe, expect, it } from "vitest";
import { evaluateAgainstLeadLabels } from "../src/core/evaluator.js";

const labels = [
  { ticket_id: "T1", issue_type: "plan_limit", who_acts: "customer" },
  { ticket_id: "T2", issue_type: "platform_bug", who_acts: "dev" },
];

describe("lead label evaluator", () => {
  it("returns zero accuracy when there are no labels", () => {
    const result = evaluateAgainstLeadLabels([], []);
    expect(result.issueAccuracy).toBe(0);
    expect(result.whoActsAccuracy).toBe(0);
    expect(result.combinedAccuracy).toBe(0);
  });
  it("reports exact matches and renders a markdown table", () => {
    const result = evaluateAgainstLeadLabels(
      [
        { ticket_id: "T1", issueTypeKey: "plan_limit", whoActs: "customer" },
        { ticket_id: "T2", issueTypeKey: "platform_bug", whoActs: "dev" },
      ],
      labels,
    );
    expect(result.issueAccuracy).toBe(1);
    expect(result.whoActsAccuracy).toBe(1);
    expect(result.combinedAccuracy).toBe(1);
    expect(result.markdown).toContain(
      "| T1 | plan_limit | plan_limit | customer | customer | ✓ |",
    );
  });
  it("counts issue and owner mismatches independently and handles missing IDs", () => {
    const result = evaluateAgainstLeadLabels(
      [{ ticket_id: "T1", issueTypeKey: "plan_limit", whoActs: "agent" }],
      labels,
    );
    expect(result.rows[0]).toMatchObject({
      issue_match: true,
      who_match: false,
    });
    expect(result.rows[1]).toMatchObject({
      actual_issue: "",
      actual_who: "",
      issue_match: false,
      who_match: false,
    });
    expect(result.issueAccuracy).toBe(0.5);
    expect(result.whoActsAccuracy).toBe(0);
    expect(result.combinedAccuracy).toBe(0);
    expect(result.markdown).toContain("| T2 | platform_bug |  | dev |  | ✗ |");
  });
});
