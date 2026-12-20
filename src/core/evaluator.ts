export function evaluateAgainstLeadLabels(
  records: { ticket_id: string; issueTypeKey: string; whoActs: string }[],
  labels: { ticket_id: string; issue_type: string; who_acts: string }[],
) {
  const rows = labels.map((l) => {
    const r = records.find((x) => x.ticket_id === l.ticket_id);
    return {
      ticket_id: l.ticket_id,
      actual_issue: r?.issueTypeKey ?? "",
      expected_issue: l.issue_type,
      actual_who: r?.whoActs ?? "",
      expected_who: l.who_acts,
      issue_match: r?.issueTypeKey === l.issue_type,
      who_match: r?.whoActs === l.who_acts,
    };
  });
  const issue = rows.filter((r) => r.issue_match).length;
  const who = rows.filter((r) => r.who_match).length;
  const combined = rows.filter((r) => r.issue_match && r.who_match).length;
  const denominator = rows.length || 1;
  return {
    issueAccuracy: issue / denominator,
    whoActsAccuracy: who / denominator,
    combinedAccuracy: combined / denominator,
    rows,
    markdown: `| Ticket | Expected issue | Actual issue | Expected owner | Actual owner | Match |\n|---|---|---|---|---|---|\n${rows.map((r) => `| ${r.ticket_id} | ${r.expected_issue} | ${r.actual_issue} | ${r.expected_who} | ${r.actual_who} | ${r.issue_match && r.who_match ? "✓" : "✗"} |`).join("\n")}`,
  };
}
