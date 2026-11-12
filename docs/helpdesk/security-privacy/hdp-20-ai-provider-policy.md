# 20 · AI Use and Provider Policy

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-20_AI_Provider_Policy.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-20 AI Use and Provider Policy** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **The provider is undecided; the owner will confirm it when implementation requires it (OS-30, HQ-07).** Decision needed on whether AI is on at all (CF-01, HQ-01). Confirmed decisions D-016a and D-016c currently forbid any generative model in Release 1 and any free-form user text reaching a model. The owner’s new scope (OS-01, OS-05) asks for AI “only when genuinely needed”. This document sets out the options; nothing here switches AI on |

## 1. Where AI could help, and where it never may

| **Use** | **Value** | **Allowed?** |
|---|---|---|
| Understanding paraphrased or mixed-language questions (map to an existing answer) | High | Only if D-016c is amended (it needs the user’s text) |
| Writing an answer from approved public passages | Medium | Only if D-016a is amended; with grounding checks |
| Translation of answers live | Medium | No; translations are approved content (D-016a) unless the owner changes this |
| Personal-data answers, safety, refusals, handover | n/a | **Never** (D-016b(6) **[C]**) |
| Deciding eligibility, advice, judging | n/a | **Never** (D-014i **[C]**) |

## 2. Options for the owner

| **Option** | **What it means** | **Privacy** | **Cost and speed** | **Recommendation** |
|---|---|---|---|---|
| A. Keep D-016a: no AI at launch | Ladder L0 to L3 and L5 only; synonyms and menus handle paraphrases | Best: no user text leaves our systems | Lowest, fastest | **Recommended for the first event**, with the AI step built and switched off |
| B. AI for understanding only | Model maps the redacted question to an existing answer ID; it writes no text | User text goes to a provider (needs amending D-016c and legal approval) | One model call on unmatched questions only (target ≤ 2%) | Recommended **after** launch if unmatched counts show a real gap (D-016b(1)) |
| C. AI writes answers from approved passages | Model writes the reply from passages; checker verifies facts | As B, plus passages | Higher cost and latency | Later, only with evidence and tests |
| D. AI with personal data |  |  |  | **Rejected** (contradicts Confirmed rules) |

Option A satisfies “AI only when genuinely needed” by starting at zero AI use and adding it only when measured evidence shows it is needed (D-016b). If the owner prefers B at launch, the owner must record an amendment of D-016a and D-016c, and the conditions in section 3 must be met first.

## 3. Conditions before any AI step is switched on (from D-016b and D-016c **[C]**)

- Measured evidence that deterministic matching misses a material share of reasonable questions (threshold set by the owner).
- Legal and provider-processing approval (OQ-16), including where the provider processes data, retention by the provider, and no training on our data.
- The model receives no records and no lookup results; if it receives user text, that is by explicit owner amendment, and redaction is an extra layer, never the control.
- A cost and latency budget; its own concurrency limit; a kill switch that works immediately.
- Its own golden tests, privacy review and load test (HT-L5), separate from launch tests.
- Label and disclosure decided again (CF-02, D-017c).
- WhatsApp: check Meta’s AI-provider policy and pricing terms for the chosen setup **[X]**.

## 4. Provider selection criteria (when the time comes)

Data processing agreement available; no training on customer data; data region and retention stated; support for Indian languages (Hindi, Odia) measured on our golden set; latency and price per call; reliability record; ability to set zero retention where offered.

## 5. Where the AI step runs

Inside the helpdesk Edge Function of the one backend. Waiting for a provider does not count toward Supabase’s 2-second CPU limit, but the Help Desk’s own 5-second timeout and budget apply, and the baseline answer is used whenever the step is skipped (HDP-30, P-03).

## 6. Logging

For every request, record only whether L4 ran, how long it took, whether its answer passed the checker, and the cost estimate. No prompts or answers with content (D-016c(4) **[C]**).
