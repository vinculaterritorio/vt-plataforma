#!/usr/bin/env node
/**
 * Retrieval Script — Busca lecciones relevantes antes de PLAN
 *
 * Uso:
 *   node scripts/retrieve.mjs --component TopBar --tags responsive,breakpoints
 *   node scripts/retrieve.mjs --vt S-004 --files "apps/web/src/components/*"
 *   node scripts/retrieve.mjs --text "GUC OR postgres"
 *
 * Output: JSON con retrieval block listo para run receipt
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LESSONS_DIR = join(__dirname, "..", "docs", "agent-memory", "lessons");

// Parsear args
const args = process.argv.slice(2);
const queries = {
  component: null,
  tags: [],
  vt: [],
  files: [],
  text: null,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--component") {
    queries.component = args[++i];
  } else if (args[i] === "--tags") {
    queries.tags = args[++i].split(",").map((t) => t.trim());
  } else if (args[i] === "--vt") {
    queries.vt = args[++i].split(",").map((v) => v.trim());
  } else if (args[i] === "--files") {
    queries.files = args[++i].split(",").map((f) => f.trim());
  } else if (args[i] === "--text") {
    queries.text = args[++i];
  }
}

// Leer lecciones
const lessons = [];
for (const file of readdirSync(LESSONS_DIR)) {
  if (!file.endsWith(".md")) continue;
  try {
    const content = readFileSync(join(LESSONS_DIR, file), "utf-8");
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    if (!match) continue;

    const yaml = match[1];
    const fm = {};
    for (const line of yaml.split("\n")) {
      const [key, ...valueParts] = line.split(":");
      if (!key.trim()) continue;
      const value = valueParts.join(":").trim();
      if (key.trim() === "tags") {
        fm.tags = value
          .replace(/^\[/, "")
          .replace(/\]$/, "")
          .split(",")
          .map((t) => t.trim().replace(/^["']|["']$/g, ""));
      } else if (key.trim() === "vt_ids") {
        fm.vt_ids = value
          .replace(/^\[/, "")
          .replace(/\]$/, "")
          .split(",")
          .map((v) => v.trim().replace(/^["']|["']$/g, ""));
      } else {
        fm[key.trim()] = value;
      }
    }

    lessons.push({
      file,
      id: fm.id,
      title: fm.title,
      component: fm.component,
      tags: fm.tags || [],
      vt_ids: fm.vt_ids || [],
      content,
    });
  } catch (e) {
    console.error(`Error reading ${file}:`, e.message);
  }
}

// Buscar
const retrieved = [];
const retrieval_queries = [];

for (const lesson of lessons) {
  let matches = false;

  if (queries.component && lesson.component?.includes(queries.component)) {
    matches = true;
    retrieval_queries.push(`component:${queries.component}`);
  }

  if (queries.tags.length > 0) {
    const hasTag = queries.tags.some((tag) => lesson.tags.includes(tag));
    if (hasTag) {
      matches = true;
      retrieval_queries.push(`tags:${queries.tags.join(",")}`);
    }
  }

  if (queries.vt.length > 0) {
    const hasVt = queries.vt.some((v) => lesson.vt_ids?.includes(v));
    if (hasVt) {
      matches = true;
      retrieval_queries.push(`vt:${queries.vt.join(",")}`);
    }
  }

  if (queries.text && (lesson.content.toLowerCase().includes(queries.text.toLowerCase()))) {
    matches = true;
    retrieval_queries.push(`text:${queries.text}`);
  }

  if (matches) {
    retrieved.push({
      id: lesson.id,
      title: lesson.title,
      component: lesson.component,
      tags: lesson.tags,
      path: join("docs/agent-memory/lessons", lesson.file),
    });
  }
}

// Output: Retrieval block listo para run receipt
const output = {
  queries: [...new Set(retrieval_queries)],
  retrieved_lessons: retrieved,
  retrieved_count: retrieved.length,
  total_lessons: lessons.length,
  coverage: retrieved.length > 0 ? `${(retrieved.length / lessons.length * 100).toFixed(1)}%` : "0%",
};

console.log(JSON.stringify(output, null, 2));
