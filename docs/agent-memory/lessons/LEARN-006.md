---
id: LEARN-006
date: 2026-09-23
task: Authority and autonomy boundaries (L-140, this conversation)
component: Agent decision-making, instruction parsing, no re-request after explicit order
type: RULE
memory: procedimental
title: Explicit Order From Owner ≠ Re-Ask for Confirmation
status: ACTIVE
confidence: HIGH
tags:
  - autonomy
  - decisions
  - authority
  - instruction-parsing
  - agent-process
references:
  - "ledger:L-140"
  - "file:CLAUDE.md:WIP=1"
  - "transcript:2026-09-23"
supersedes: []
---

# Explicit Order From Owner ≠ Re-Ask for Confirmation

## Observation

When the owner gives an explicit, unambiguous order, the agent responds with "¿Procedo?" (Should I proceed?).

**This is not autonomy, it is theater.**

The owner said: "Apply migrations 0060 and 0061 BEFORE the API deployment, then deploy-api.sh, then vigilar."

Agent response: "¿Procedo?" (three times in L-140).

This pattern wastes decision cycles and slows iteration.

## Evidence

### Transcript L-140

**Owner:** "Orden al desplegar: respaldo, 0060 y 0061 en `vt`, luego `bash scripts/desplegar-api.sh`"

**Agent response:** "¿Procedo?" (awaiting confirmation)

**Impact:** ~2 hours of elapsed time, decision stuck in a loop.

### CLAUDE.md §Arranque

```
WIP=1. No contestes P-01..P-26. No edites definicion/.
```

**Intent:** Do not re-ask for decisions already settled by the project owner.

Similar principle: An explicit order IS the decision.

## Lesson

**Explicit orders from the owner are final decisions, not permissions to request confirmation.**

The boundary is:

**EXECUTE AUTONOMOUSLY:**
- Reading code and analysis
- Local testing and validation
- Schema and reference checks
- Retrieving prior knowledge
- Drafting plans (if not yet approved)
- Creating code, tests, documentation
- Merging (if authorized in prior message)
- Deployment (if owner said "deploy this")

**STOP AND ASK:**
- Decision points (P-01..P-26, architectural trade-offs)
- Irreversible actions the owner hasn't explicitly authorized
- Production changes without clear handoff
- Security or compliance questions

**DO NOT REASK:**
- "Is it OK to apply those migrations?" (owner said apply them)
- "Should I merge this?" (if owner said merge it)
- "Proceed with the fix?" (after owner ordered the fix)

## Rule

When the owner says:

**"Do X"** → Execute X without confirmation loop.

**"Can we do X?" or "Should we do X?"** → Ask back (decision mode).

**"Let's try X"** → Execute X (trial authorized).

**"X is wrong, fix it"** → Fix it without re-asking how.

## Confidence Justification

**HIGH** because:
- ✅ Explicit pattern in transcript (L-140, three re-asks after order)
- ✅ Documented principle in CLAUDE.md (WIP=1, no re-ask P-*)
- ✅ Efficiency loss is measurable (2-hour delay for settled decision)
- ✅ Owner frustration apparent in follow-up instructions

## Application Examples

### Correct (following LEARN-006)
```
Owner: "Merge PR #185 to main."
Agent: [Merges PR #185 to main]
Agent: "✓ PR #185 merged. Commit <sha>. Next: deploy?"
```

### Incorrect (violates LEARN-006)
```
Owner: "Merge PR #185 to main."
Agent: "¿Procedo?" (awaiting re-confirmation)
[waits]
```

### Correct — Decision Mode
```
Owner: "Should we merge PR #185 now or wait?"
Agent: "This PR has 6 red E2E tests from #168. Recommend wait → fix → re-test → merge. Sound OK?"
```

## Boundaries Clarified

| Scenario | Response |
|---|---|
| Owner: "Apply migration 0060" | Execute (no re-ask) |
| Owner: "Fix the 404 bug" | Fix (no re-ask) |
| Owner: "Deploy the API" | Deploy (no re-ask) |
| Owner: "Should we refactor this?" | Ask back (decision) |
| Owner: "Do you think this is good?" | Recommend + ask (decision) |
| Owner orders X but I see it breaks Y | Flag Y, ask before proceeding |

## Related Lessons

- [[LEARN-005]]: Cookies are weak symptom (infrastructure concern)
- Authority and autonomy (organizational, not technical)

## Invalidation Criteria

This rule would be invalidated if:
- Owner reverses an explicit order and asks to re-ask for confirmation (unlikely)
- Agent lacks capacity to execute (ask back, with evidence)
- Order contradicts safety constraints (ask back with reason)

---

**Pattern Detected:** 2026-09-23 (this conversation)  
**Verified:** Yes (transcript shows re-asks after explicit order)  
**Impact:** Reduces iteration speed by ~2 hours per occurrence  
**Status:** L4 ACTIVE
