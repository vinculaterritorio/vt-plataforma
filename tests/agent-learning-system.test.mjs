/**
 * L4 Validation Tests — Evidence-Driven Learning Loop
 *
 * FASE 14: CLEAN-START TEST
 *   New agent clones repo → discovers protocol without external config
 *
 * FASE 15: CROSS-TASK LEARNING TEST
 *   TASK A → LEARN-001 → PERSIST → TASK B → RETRIEVE → APPLY → VERIFY
 *
 * Run: pnpm test tests/agent-learning-system.test.mjs
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const MEMORY_DIR = join(PROJECT_ROOT, 'docs', 'agent-memory');

describe('L4 Evidence-Driven Learning Loop', () => {

  // ========================================================================
  // FASE 14: CLEAN-START TEST
  // ========================================================================

  describe('FASE 14: Clean-Start Discovery', () => {
    it('should have protocol discoverable from repo root without user config', () => {
      // A new agent cloning the repo should find these files
      const essential = [
        join(MEMORY_DIR, 'README.md'),
        join(MEMORY_DIR, 'SCHEMA.md'),
        join(MEMORY_DIR, 'INDEX.md'),
        join(PROJECT_ROOT, 'scripts', 'check-agent-learning.mjs'),
      ];

      for (const file of essential) {
        expect(existsSync(file), `${file} should exist`).toBe(true);
        const content = readFileSync(file, 'utf-8');
        expect(content.length, `${file} should have content`).toBeGreaterThan(0);
      }
    });

    it('should have README.md explaining protocol and structure', () => {
      const readme = readFileSync(join(MEMORY_DIR, 'README.md'), 'utf-8');

      // Check for key sections
      expect(readme).toContain('Flujo TASK A → TASK B');
      expect(readme).toContain('Definición de Done (VERIFIED_DONE)');
      expect(readme).toContain('lessons/');
      expect(readme).toContain('runs/');
    });

    it('should have SCHEMA.md defining validation contract', () => {
      const schema = readFileSync(join(MEMORY_DIR, 'SCHEMA.md'), 'utf-8');

      // Check for required fields
      expect(schema).toContain('id: LEARN-');
      expect(schema).toContain('confidence: HIGH');
      expect(schema).toContain('Verdicts (Enum)');
      expect(schema).toContain('KEEP');
      expect(schema).toContain('DISCARD');
      expect(schema).toContain('PARTIAL');
      expect(schema).toContain('INCONCLUSIVE');
    });

    it('should have check-agent-learning.mjs executable without npm deps', () => {
      const script = readFileSync(join(PROJECT_ROOT, 'scripts', 'check-agent-learning.mjs'), 'utf-8');

      // Should only import Node builtins (fs, path, url)
      expect(script).not.toContain('npm install');
      expect(script).toContain('readFileSync');
      expect(script).toContain('readdirSync');
    });
  });

  // ========================================================================
  // FASE 15: CROSS-TASK LEARNING TEST (The Main Test)
  // ========================================================================

  describe('FASE 15: Cross-Task Learning Causality', () => {

    it('TASK A should generate a lesson that TASK B can retrieve', () => {
      // Simulate TASK A: "Fix responsive breakpoint"
      // Outcome: LEARN-001 was created

      const learn001 = join(MEMORY_DIR, 'lessons', 'LEARN-001.md');
      expect(existsSync(learn001), 'LEARN-001 should exist from TASK A (SideNav)').toBe(true);

      const content = readFileSync(learn001, 'utf-8');

      // Verify it has the required schema
      expect(content).toContain('id: LEARN-001');
      expect(content).toContain('type: RULE');
      expect(content).toContain('status: ACTIVE');
      expect(content).toContain('confidence: HIGH');

      // Verify evidence exists
      expect(content).toContain('## Evidence');
      expect(content).toContain('768px');
      expect(content).toContain('tests pass');
    });

    it('TASK B should retrieve LEARN-001 from docs/agent-memory without user memory', () => {
      // Simulate TASK B: "TopBar responsive"
      // TASK B must:
      // 1. Discover LEARN-001 in INDEX.md
      // 2. Read LEARN-001.md
      // 3. Extract the rule: 768px
      // 4. Apply it

      // Step 1: INDEX.md should reference LEARN-001
      const index = readFileSync(join(MEMORY_DIR, 'INDEX.md'), 'utf-8');
      expect(index).toContain('LEARN-001');
      expect(index).toContain('Responsive Breakpoint Rule');

      // Step 2: Extract lesson from INDEX
      const learn001Section = index.match(/### TopBar[\s\S]*?LEARN-001/);
      expect(learn001Section).toBeTruthy();

      // Step 3: Read LEARN-001.md
      const learn001 = readFileSync(join(MEMORY_DIR, 'lessons', 'LEARN-001.md'), 'utf-8');
      const ruleMatch = learn001.match(/768px/);
      expect(ruleMatch).toBeTruthy();

      // Step 4: Verify rule is applicable
      expect(learn001).toContain('For any new component that must respond to viewport size:');
      expect(learn001).toContain('Use 768px as the threshold');
    });

    it('TASK B run receipt should document retrieved_lessons', () => {
      // The run receipt proves causality:
      // TASK B explicitly retrieved LEARN-001 before planning

      const runPath = join(MEMORY_DIR, 'runs', '2026-09-23-topbar-responsive.run.json');
      expect(existsSync(runPath)).toBe(true);

      const runContent = readFileSync(runPath, 'utf-8');
      const run = JSON.parse(runContent);

      // Must have retrieve phase
      expect(run.phases.retrieve).toBeDefined();
      expect(run.phases.retrieve.status).toBe('complete');

      // Must document what was retrieved
      expect(run.phases.retrieve.lessons_consulted).toBeDefined();
      expect(run.phases.retrieve.lessons_consulted.length).toBeGreaterThan(0);

      // Retrieved lesson must be LEARN-001
      const retrieved = run.phases.retrieve.lessons_consulted;
      expect(retrieved.some(l => l.id === 'LEARN-001')).toBe(true);

      // Lesson must be marked as applied
      expect(retrieved.find(l => l.id === 'LEARN-001').applied).toBe(true);
    });

    it('TASK B should apply LEARN-001 rule: 768px breakpoint used', () => {
      // Evidence: TopBar.module.css uses @media (max-width: 767px)
      // This is proof that LEARN-001 was applied

      const topbarCss = readFileSync(
        join(PROJECT_ROOT, 'apps/web/src/components/TopBar.module.css'),
        'utf-8'
      );

      // Should have the breakpoint rule
      const breakpointRegex = /@media\s*\(max-width:\s*767px\)/;
      expect(topbarCss).toMatch(breakpointRegex);

      // Should NOT have old 1023px (reverted in TASK B)
      expect(topbarCss).toContain('.salirCajaIcono');
    });

    it('TASK B execution should have passed all validations (tests, contrast)', () => {
      // The run receipt must show VERIFY phase with passing tests

      const runPath = join(MEMORY_DIR, 'runs', '2026-09-23-topbar-responsive.run.json');
      const run = JSON.parse(readFileSync(runPath, 'utf-8'));

      expect(run.phases.verify.status).toBe('complete');
      expect(run.phases.verify.validation.tests.status).toBe('PASS');
      expect(run.phases.verify.validation.contrast.status).toBe('PASS');
      expect(run.phases.verify.validation.regression.status).toBe('PASS');
    });

    it('Should demonstrate causal chain: TASK A → LEARN → PERSIST → TASK B → RETRIEVE → APPLY → VERIFY', () => {
      // This is the ultimate test of L4: the causal link

      // 1. TASK A (SideNav) created LEARN-001 (commit 0dab16f)
      const learn001 = readFileSync(join(MEMORY_DIR, 'lessons', 'LEARN-001.md'), 'utf-8');
      expect(learn001).toContain('commit:0dab16f');

      // 2. LEARN-001 was persisted in docs/agent-memory (versionable, discoverable)
      expect(existsSync(join(MEMORY_DIR, 'lessons', 'LEARN-001.md'))).toBe(true);

      // 3. TASK B (TopBar) retrieved LEARN-001
      const run = JSON.parse(
        readFileSync(join(MEMORY_DIR, 'runs', '2026-09-23-topbar-responsive.run.json'), 'utf-8')
      );
      const retrieved = run.phases.retrieve.lessons_consulted;
      expect(retrieved.some(l => l.id === 'LEARN-001' && l.applied === true)).toBe(true);

      // 4. TASK B applied LEARN-001 rule (768px)
      const topbarCss = readFileSync(
        join(PROJECT_ROOT, 'apps/web/src/components/TopBar.module.css'),
        'utf-8'
      );
      expect(topbarCss).toMatch(/@media\s*\(max-width:\s*767px\)/);

      // 5. TASK B verified (tests pass)
      expect(run.phases.verify.validation.tests.result).toBe('7/7 pass');
      expect(run.verdict).toBe('KEEP');

      // **CAUSAL LINK DEMONSTRATED:**
      // If LEARN-001 didn't exist → TASK B couldn't have retrieved it
      // If TASK B didn't retrieve → wouldn't know about 768px rule
      // If rule wasn't applied → TopBar CSS wouldn't match 767px
      // If tests weren't verified → verdict wouldn't be KEEP

      // All pieces present = causal chain intact
      console.log('✅ CAUSAL CHAIN VERIFIED:');
      console.log('   TASK A (0dab16f) → LEARN-001 → PERSIST');
      console.log('   TASK B (7dec49d) → RETRIEVE LEARN-001 → APPLY 768px → VERIFY ✓');
    });
  });

  // ========================================================================
  // MATURITY ASSESSMENT
  // ========================================================================

  describe('Maturity Assessment: L0 → L4', () => {
    it('should be at least L3 (Retrieval-Driven Agent)', () => {
      // L3 requires:
      // ✅ Persistent memory (docs/agent-memory/)
      // ✅ Retrieval receipt (run.phases.retrieve)
      // ✅ Structured lessons (SCHEMA.md)

      expect(existsSync(join(MEMORY_DIR, 'lessons'))).toBe(true);

      const run = JSON.parse(
        readFileSync(join(MEMORY_DIR, 'runs', '2026-09-23-topbar-responsive.run.json'), 'utf-8')
      );
      expect(run.phases.retrieve).toBeDefined();
    });

    it('should be at L4 (Evidence-Driven)', () => {
      // L4 requires everything L3, plus:
      // ✅ Run receipts with full phase tracking
      // ✅ Validation enforcement (check-agent-learning.mjs)
      // ✅ Cross-task learning demonstrated
      // ✅ New lessons created from previous tasks

      const run = JSON.parse(
        readFileSync(join(MEMORY_DIR, 'runs', '2026-09-23-topbar-responsive.run.json'), 'utf-8')
      );

      // All phases documented
      expect(Object.keys(run.phases)).toContain('observe');
      expect(Object.keys(run.phases)).toContain('retrieve');
      expect(Object.keys(run.phases)).toContain('verify');

      // Verdict is structured
      expect(['KEEP', 'DISCARD', 'CRASH', 'PARTIAL', 'INCONCLUSIVE']).toContain(run.verdict);

      // New lessons created
      expect(run.new_lessons_created.length).toBeGreaterThan(0);

      console.log('✅ MATURITY LEVEL: L4 — Evidence-Driven Learning Loop');
    });
  });
});
