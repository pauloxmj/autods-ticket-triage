| Ticket | Expected issue | Actual issue | Expected owner | Actual owner | Match |
|---|---|---|---|---|---|
| T001 | store_disconnected | store_disconnected | customer | customer | ✓ |
| T003 | variant_limit | variant_limit | customer | customer | ✓ |
| T005 | platform_bug | platform_bug | dev | dev | ✓ |
| T006 | store_disconnected | store_disconnected | customer | customer | ✓ |
| T007 | supplier_removed | supplier_removed | customer | customer | ✓ |
| T008 | not_tech_billing | not_tech_billing | billing_team | billing_team | ✓ |
| T010 | plan_limit | plan_limit | customer | customer | ✓ |
| T011 | plan_limit | plan_limit | customer | customer | ✓ |
| T012 | platform_bug | platform_bug | dev | dev | ✓ |
| T018 | supplier_removed | supplier_removed | customer | customer | ✓ |
| T033 | store_disconnected | store_disconnected | agent | agent | ✓ |
| T041 | platform_bug | platform_bug | dev | dev | ✓ |
| T045 | plan_limit | plan_limit | customer | customer | ✓ |
| T089 | variant_limit | variant_limit | customer | customer | ✓ |
| T105 | store_disconnected | store_disconnected | customer | customer | ✓ |
| T120 | not_tech_billing | not_tech_billing | billing_team | billing_team | ✓ |
| T136 | store_disconnected | store_disconnected | customer | customer | ✓ |
| T173 | plan_limit | plan_limit | customer | customer | ✓ |
| T181 | store_disconnected+variant_limit | store_disconnected+variant_limit | customer | customer | ✓ |
| T189 | plan_limit | plan_limit | customer | customer | ✓ |

## Evaluation summary

- **Accuracy:** 20/20 (100.0%) across issue type, action owner, and combined match.
- **Differences vs. lead_labels.csv:** None (0 mismatches on classification or action owner). Draft QA noted billing-routing wording on T011/T173 alongside the Settings > Plan self-serve instruction; T152’s three-issue prose omission was outside the 20-ticket set.
- **200-ticket run:** gemini-3.5-flash-lite; 265,045 input tokens; 31,938 output tokens; actual free-tier spend $0.0000. Paid-tier equivalents: $0.1594 on Gemini 3.5 Flash-Lite or $0.0425 on Claude Haiku 5.5.
