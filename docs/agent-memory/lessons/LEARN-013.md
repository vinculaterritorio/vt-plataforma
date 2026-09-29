---
id: LEARN-013
date: 2026-09-24
task: Diagnose AiPanel test failures (userEvent timing + input state)
component: packages/ui/src/components/ai-panel/ai-panel.test.tsx
type: FACT
memory: falla
title: Test Instability — UserEvent Timing and Input Corruption
status: ACTIVE
confidence: MEDIUM
tags:
  - testing
  - userEvent
  - timing
  - input-state
  - vitest
references:
  - "issue:#126"
  - "file:packages/ui/src/components/ai-panel/ai-panel.test.tsx:18-44"
  - "run:2026-09-24-gate-blocked"
supersedes: []
---

# Test Instability — UserEvent Timing and Input Corruption

## Observation

AiPanel component has 2 test failures in `ai-panel.test.tsx`:

1. **Test Timeout (5000ms):** `shows 'Editado' badge when text is modified` → Error: Test timed out in 5000ms
2. **Input Corruption:** `calls onApply with edited text and wasEdited flag` → received "usuarTieoxto modificado" instead of "Texto modificado"

Both failures suggest timing issue in userEvent setup or input handling.

## Failure Scenario

```typescript
// Test expects:
expect(onApply).toHaveBeenCalledWith("Texto modificado", true);

// Received:
expect(onApply).toHaveBeenCalledWith("usuarTieoxto modificado", true);
//                                    ^^^^^^^ Corrupted input
```

**Symptom:** Characters interleaved (`usuarTieo` = "usuario" + "Tieo", then "xto modificado"). Suggests userEvent clicks/types overlapping or input state not cleared between interactions.

## Evidence

- **Test output:** `/tmp/vt-puerta-1030/tests--tipos-y-lint.log`
- **Test file:** `packages/ui/src/components/ai-panel/ai-panel.test.tsx` lines 18-44
- **Reproduction:** `pnpm --dir packages/ui test` → FAIL (2/2 tests fail consistently)
- **Context:** Tests run as part of `pnpm gate` suite (full verification)

## Lesson

UserEvent timing issues in Vitest can manifest as:
1. Timeouts (event handler not firing, async not awaited)
2. Input state corruption (multiple events queued, executed out of order)

**Root cause candidates:**
- `userEvent.setup()` not properly awaited between interactions
- Input value not reset between test cases
- `waitFor` timeout too short for actual DOM updates
- userEvent not waiting for previous actions to complete

## Rule

When testing components with text input + AI suggestions (textarea modifications):

1. **Ensure userEvent.setup() is awaited and unique per test**
   ```typescript
   const user = userEvent.setup(); // Create once per test
   render(<AiPanel {...props} />);
   ```

2. **Wait for input element to be stable before interacting**
   ```typescript
   const input = await screen.findByRole('textbox'); // findByRole, not getByRole
   await user.clear(input); // Ensure cleared state
   await user.type(input, "new text");
   ```

3. **Increase timeout for async components**
   ```typescript
   vi.setConfig({ testTimeout: 10000 }); // or pass to individual test
   ```

4. **Verify spy was called AFTER all async operations settle**
   ```typescript
   await user.click(applyButton);
   await waitFor(() => {
     expect(onApply).toHaveBeenCalledWith("expected text", true);
   });
   ```

## Application Examples

**Example 1: Fixing AiPanel test**
- Use `findByRole` instead of `getByRole` for initial input lookup
- Add `await user.clear(input)` before typing
- Wrap expectation in `waitFor` with explicit timeout

**Example 2: Testing rapid user interactions**
- Ensure each `user.type()`, `user.click()` is awaited before next
- Use `userEvent.tripleClick()` for text selection, not manual selection

## Related Lessons

- [[LEARN-012]]: Schema strictness (applies to test expectations: spy calls must match exactly)
- [[LEARN-011]]: Production Config Verification (timeout values should be configurable, not hardcoded)

## Invalidation Criteria

This lesson is invalidated if:
- Vitest/userEvent API changes `setup()` semantics
- AiPanel test passes consistently without the fixes above
- Root cause is identified as something other than userEvent timing

---

**Status:** ACTIVE but requires verification in fix. Next: Create fix PR for AiPanel tests, apply Rule above, verify pass rate.
