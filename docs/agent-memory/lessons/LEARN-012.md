---
id: LEARN-012
date: 2026-09-24
task: Fix broken run receipts — normalize schema
component: docs/agent-memory/runs/
type: RULE
memory: procedimental
title: Run Receipt Schema Must Be Strict — No Optional Fields
status: ACTIVE
confidence: HIGH
tags:
  - agent-learning
  - schema
  - validation
references:
  - "commit:2026-09-24-fix-run-receipts"
  - "file:scripts/check-agent-learning.mjs"
  - "file:docs/agent-memory/SCHEMA.md"
  - "file:docs/agent-memory/runs/2026-09-23-capabilities-threshold-99.run.json"
supersedes: []
---

# Run Receipt Schema Must Be Strict — No Optional Fields

## Observation

Five run receipts (2026-09-23) were created with incomplete structure:

- Missing required `phases` object (should contain observe/retrieve/plan/execute/verify sub-phases)
- Missing required `links` object (commit, issue, pr, ledger_line)
- Invalid `verdict` enum (`"CONTINUE"` is not in KEEP/DISCARD/CRASH/PARTIAL/INCONCLUSIVE)

**Problem:** Validation script `pnpm check:learning` failed with 6 errors, blocking L4 completeness check.

## Evidence

### Pre-fix Validation
```bash
pnpm check:learning
❌ Validation failed!
6 error(s):
  • 2026-09-23-capabilities-threshold-99.run.json: Missing required field: phases
  • 2026-09-23-capabilities-threshold-99.run.json: Missing required field: links
  • 2026-09-23-openapi-vs-nest-71.run.json: Missing required field: phases
  • 2026-09-23-pgsslmode-config-178.run.json: Missing required field: phases
  • 2026-09-23-ui-126-components.run.json: Missing required field: phases
  • 2026-09-23-ui-126-components.run.json: Invalid verdict "CONTINUE"
```

### Post-fix Validation
```bash
pnpm check:learning
✅ All validations passed!
Agent Learning Loop is L4-ready.
Status: 9 active lessons
```

## Lesson

Run receipts are the **durable record** of task execution. Any field not in schema risks corruption during validation runs.

**Never treat a run receipt as "mostly correct":**
- A missing `phases` field can't be inferred (was the task broken down or executed linearly?)
- A missing `links` field orphans the task from its PR/commit/issue
- An invalid `verdict` enum value breaks downstream tooling that depends on exact enum parsing

## Rule

**When creating a run receipt (whether during task or in post-analysis):**

1. **Always include all required fields:** `phases` (with all 5 sub-phases), `links` (with commit/issue/pr/ledger_line)
2. **Verify enum values:** `verdict` must be exactly one of: `KEEP`, `DISCARD`, `CRASH`, `PARTIAL`, `INCONCLUSIVE`
3. **Run validation before commit:** `pnpm check:learning` must exit 0 before merging runs/
4. **Normalize `phases` structure:** each sub-phase (observe/retrieve/plan/execute/verify) must have `status` and `summary` or `steps` or `validation`

**Example structure:**
```json
{
  "phases": {
    "observe": { "status": "complete", "summary": "..." },
    "retrieve": { "status": "complete", "lessons_consulted": [...] },
    "plan": { "status": "complete", "steps": [...] },
    "execute": { "status": "complete", "summary": "..." },
    "verify": { "status": "complete", "validation": {...} }
  },
  "links": {
    "commit": "...",
    "issue": "#...",
    "pr": "#...",
    "ledger_line": "L-..."
  },
  "verdict": "KEEP|DISCARD|CRASH|PARTIAL|INCONCLUSIVE"
}
```

## Confidence Justification

**HIGH:** Schema is formal (SCHEMA.md §Run Receipt), validator is deterministic (check-agent-learning.mjs enforces enum and required fields), and fix was verified with `pnpm check:learning` exit 0.

## Application Examples

**Example 1: After completing a task, before documenting LEARN-NNN:**
- Verify `verdict` is valid (not "CONTINUE" or "IN_PROGRESS")
- Ensure `phases` has all 5 keys
- Check `links.issue` points to GitHub issue
- Run `pnpm check:learning` to fail fast

**Example 2: Reviewing an old run receipt:**
- If validator output shows "Missing required field", don't manually patch it
- Instead, understand why it was incomplete (interrupted task? missing phase?)
- Repair the run receipt and re-validate

## Related Lessons

- [[LEARN-001]]: Responsive Breakpoint Rule (example of a HIGH-confidence lesson with complete evidence)
- [[LEARN-004]]: Deploy Identity Verification (shares same strictness philosophy)

## Invalidation Criteria

This lesson is invalidated if:
- Validator is changed to allow optional `phases` or `links`
- A new `verdict` enum value is added without updating this rule
- More than 5 sub-phases appear in a run receipt

---

**Lesson Status:** VERIFIED_DONE (created 2026-09-24, validated with `pnpm check:learning` exit 0)
