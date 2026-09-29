#!/usr/bin/env node
/**
 * Validador de Agent Learning Loop (L4 — Evidence-Driven)
 *
 * Enforcement automático del protocolo de aprendizaje.
 * Verifica: schema, referencias, verdicts, confidence, integridad de ledger.
 *
 * Uso:
 *   node scripts/check-agent-learning.mjs
 *   pnpm check:learning
 */

import { readFileSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { validateStore } from "./agent-learning-store.mjs";

// Contrato v2 (S-011). Se reexporta aquí porque las pruebas y agent-learning.mjs
// lo importan desde la puerta; importar este archivo NO ejecuta la validación.
export { ledgerPrefix, validateSchema, validateStore, searchLessons, findPreviousAttempts, buildIndex } from "./agent-learning-store.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MEMORY_DIR = resolve(__dirname, "..", "docs", "agent-memory");

let exitCode = 0;
const failures = [];

// ============================================================================
// VALIDADORES
// ============================================================================

function validateLesson(filePath, content) {
  const failures = [];

  // Parsear frontmatter
  // core.autocrlf saca las lecciones con CRLF en Windows; sin normalizar, ninguna parsea.
  const match = content.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  if (!match) {
    return [`${filePath}: Missing YAML frontmatter`];
  }

  let frontmatter = {};
  try {
    const yaml = match[1];
    // Parseador YAML simple (sin dependencias)
    const lines = yaml.split("\n");
    for (const line of lines) {
      const [key, ...valueParts] = line.split(":");
      if (!key.trim()) continue;
      const value = valueParts.join(":").trim();
      frontmatter[key.trim()] = value || null;
    }
  } catch (e) {
    return [`${filePath}: Invalid YAML — ${e.message}`];
  }

  // Campos requeridos
  const required = ["id", "date", "task", "component", "type", "title", "status", "confidence"];
  for (const field of required) {
    if (!frontmatter[field]) {
      failures.push(`${filePath}: Missing required field: ${field}`);
    }
  }

  // Enums
  const typeEnum = ["FACT", "INFERENCE", "HYPOTHESIS", "LESSON", "RULE"];
  if (frontmatter.type && !typeEnum.includes(frontmatter.type)) {
    failures.push(
      `${filePath}: Invalid type "${frontmatter.type}". Must be one of: ${typeEnum.join(", ")}`
    );
  }

  const statusEnum = ["ACTIVE", "SUPERSEDED", "INVALIDATED"];
  if (frontmatter.status && !statusEnum.includes(frontmatter.status)) {
    failures.push(
      `${filePath}: Invalid status "${frontmatter.status}". Must be one of: ${statusEnum.join(", ")}`
    );
  }

  const confidenceEnum = ["LOW", "MEDIUM", "HIGH"];
  if (frontmatter.confidence && !confidenceEnum.includes(frontmatter.confidence)) {
    failures.push(
      `${filePath}: Invalid confidence "${frontmatter.confidence}". Must be one of: ${confidenceEnum.join(", ")}`
    );
  }

  // Confidence debe estar justificado en el documento
  if (frontmatter.confidence === "HIGH") {
    if (!content.includes("Evidence") || !content.includes("validation")) {
      console.warn(
        `⚠️  ${filePath}: HIGH confidence but limited evidence citations. Review §Evidence.`
      );
    }
  }

  // ID debe coincidir con nombre de archivo
  const expectedId = `LEARN-${filePath.match(/LEARN-(\d+)\.md/)?.[1] || "???"}`;
  if (frontmatter.id !== expectedId) {
    failures.push(
      `${filePath}: ID mismatch. Frontmatter has "${frontmatter.id}", file is "${expectedId}"`
    );
  }

  return failures;
}

function validateRunReceipt(filePath, content) {
  const failures = [];

  let receipt;
  try {
    receipt = JSON.parse(content);
  } catch (e) {
    return [`${filePath}: Invalid JSON — ${e.message}`];
  }

  // Campos requeridos
  const required = ["id", "timestamp", "task", "phases", "verdict", "links"];
  for (const field of required) {
    if (!(field in receipt)) {
      failures.push(`${filePath}: Missing required field: ${field}`);
    }
  }

  // Verdict enum
  const verdictEnum = ["KEEP", "DISCARD", "CRASH", "PARTIAL", "INCONCLUSIVE"];
  if (receipt.verdict && !verdictEnum.includes(receipt.verdict)) {
    failures.push(
      `${filePath}: Invalid verdict "${receipt.verdict}". Must be one of: ${verdictEnum.join(", ")}`
    );
  }

  // VERIFIED_DONE exige una fase VERIFY completa. Una prueba «hipotética» o
  // «pendiente» no certifica nada (S-011 criterio 4).
  if (receipt.task_state === "VERIFIED_DONE" && receipt.phases?.verify?.status !== "complete") {
    failures.push(`${filePath}: task_state VERIFIED_DONE sin phases.verify.status "complete"`);
  }

  // new_lessons_created debe apuntar a LEARN-### que existen
  if (receipt.new_lessons_created && Array.isArray(receipt.new_lessons_created)) {
    const lessonDir = join(MEMORY_DIR, "lessons");
    for (const lessonId of receipt.new_lessons_created) {
      const lessonPath = join(lessonDir, `${lessonId}.md`);
      if (!existsSync(lessonPath)) {
        failures.push(
          `${filePath}: References non-existent lesson ${lessonId} (expected at ${lessonPath})`
        );
      }
    }
  }

  // Timestamp debe ser ISO 8601
  if (receipt.timestamp && !receipt.timestamp.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z?$/)) {
    failures.push(`${filePath}: Invalid timestamp format. Expected ISO 8601, got: ${receipt.timestamp}`);
  }

  return failures;
}

// ============================================================================
// VALIDACIÓN DE REFERENCIAS CRUZADAS
// ============================================================================

function validateCrossReferences(existingLessons) {
  const failures = [];
  const runDir = join(MEMORY_DIR, "runs");

  // Verificar cada run receipt que referencia lecciones
  if (existsSync(runDir)) {
    for (const file of readdirSync(runDir)) {
      if (!file.endsWith(".run.json")) continue;
      const filePath = join(runDir, file);
      const content = readFileSync(filePath, "utf-8");
      let receipt;
      try {
        receipt = JSON.parse(content);
      } catch {
        continue;
      }

      // Verificar retrieved_lessons si existen
      if (receipt.phases?.retrieve?.lessons_consulted) {
        for (const lesson of receipt.phases.retrieve.lessons_consulted) {
          if (!existingLessons.has(lesson.id)) {
            failures.push(
              `${file}: Retrieved lesson ${lesson.id} does not exist in docs/agent-memory/lessons/`
            );
          }
        }
      }

      // Verificar new_lessons_created
      if (receipt.new_lessons_created) {
        for (const lessonId of receipt.new_lessons_created) {
          if (!existingLessons.has(lessonId)) {
            failures.push(
              `${file}: Created lesson ${lessonId} does not exist in docs/agent-memory/lessons/`
            );
          }
        }
      }
    }
  }

  return failures;
}

// ============================================================================
// CHECK: lesson_violated DETECTION
// ============================================================================

function checkLessonViolated() {
  const failures = [];
  const runDir = join(MEMORY_DIR, "runs");

  if (!existsSync(runDir)) return failures;

  for (const file of readdirSync(runDir)) {
    if (!file.endsWith(".run.json")) continue;
    const filePath = join(runDir, file);
    const content = readFileSync(filePath, "utf-8");
    let receipt;
    try {
      receipt = JSON.parse(content);
    } catch {
      continue;
    }

    // Check if lesson_violated exists
    if (receipt.lesson_violated) {
      console.log(`\n⚠️  VIOLATION DETECTED in ${file}:`);
      console.log(`    Lesson: ${receipt.lesson_violated}`);
      console.log(`    This error was already known but was repeated.`);
      console.log(`    Action: Review why the lesson was not applied.`);
      console.log(`    Issue: This indicates a process failure, not missing documentation.`);

      // Note: don't fail check for violations, just alert
      // Violations are metadata for analysis, not schema errors
    }
  }

  return failures;
}

function main() {
  // ============================================================================
  // EJECUTAR VALIDACIÓN
  // ============================================================================

  console.log("🔍 Agent Learning Loop Validator (L4)");
  console.log(`📁 Memory directory: ${MEMORY_DIR}\n`);

  let existingLessons = new Set();

  // Validar lecciones
  const lessonDir = join(MEMORY_DIR, "lessons");
  if (existsSync(lessonDir)) {
    console.log("📚 Validating lessons...");
    for (const file of readdirSync(lessonDir)) {
      if (!file.endsWith(".md")) continue;
      if (file.match(/^LEARN-\d+\.md$/)) {
        const match = file.match(/LEARN-(\d+)/);
        existingLessons.add(`LEARN-${match[1]}`);
      }
      const filePath = join(lessonDir, file);
      const content = readFileSync(filePath, "utf-8");
      const errors = validateLesson(filePath, content);
      if (errors.length > 0) {
        exitCode = 1;
        failures.push(...errors);
      } else {
        console.log(`  ✓ ${file}`);
      }
    }
  }

  // Validar run receipts
  const runDir = join(MEMORY_DIR, "runs");
  if (existsSync(runDir)) {
    console.log("\n📋 Validating run receipts...");
    for (const file of readdirSync(runDir)) {
      if (!file.endsWith(".run.json")) continue;
      const filePath = join(runDir, file);
      const content = readFileSync(filePath, "utf-8");
      const errors = validateRunReceipt(filePath, content);
      if (errors.length > 0) {
        exitCode = 1;
        failures.push(...errors);
      } else {
        console.log(`  ✓ ${file}`);
      }
    }
  }

  // Validar referencias cruzadas
  console.log("\n🔗 Validating cross-references...");
  const xrefErrors = validateCrossReferences(existingLessons);
  if (xrefErrors.length > 0) {
    exitCode = 1;
    failures.push(...xrefErrors);
  } else {
    console.log("  ✓ All cross-references valid");
  }

  // Validar INDEX.md
  const indexPath = join(MEMORY_DIR, "INDEX.md");
  if (existsSync(indexPath)) {
    console.log("\n📑 Validating INDEX.md...");
    const indexContent = readFileSync(indexPath, "utf-8");
    // Simple check: INDEX debe mencionar al menos una LEARN-###
    if (/LEARN-\d+/.test(indexContent)) {
      console.log("  ✓ INDEX.md references lessons");
    } else {
      console.warn("  ⚠️  INDEX.md has no LEARN-### references");
    }
  }

  // ============================================================================
  // REPORTE
  // ============================================================================

  console.log("\n" + "=".repeat(60));

  // Check for violations
  checkLessonViolated();

  // Almacén v2: sólo cuando existe su índice. Los recibos heredados *.run.json
  // siguen bajo las reglas de arriba.
  if (existsSync(join(MEMORY_DIR, "index.json"))) {
    console.log("\n🧾 Validating v2 store (contracts.schema.json)...");
    const { errors } = validateStore(resolve(MEMORY_DIR, "..", ".."));
    if (errors.length > 0) {
      exitCode = 1;
      failures.push(...errors);
    } else {
      console.log("  ✓ v2 store valid");
    }
  }

  if (exitCode === 0) {
    console.log("✅ All validations passed!");
    console.log(`\nAgent Learning Loop is L4-ready.`);
    console.log(`Status: ${existingLessons.size} active lessons`);
  } else {
    console.log("❌ Validation failed!");
    console.log(`\n${failures.length} error(s):\n`);
    for (const failure of failures) {
      console.log(`  • ${failure}`);
    }
  }

  process.exitCode = exitCode;
}

// realpath y no el texto: bajo un enlace simbólico (macOS: /var → /private/var) las rutas no coinciden y el guion no corría, en silencio.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();
