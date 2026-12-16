/**
 * Humo autenticado M07 Modo B contra producción.
 * Uso (desde raíz plataforma, con túnel en 55991):
 *   node gobernanza/evidencia/m07-conexion-b/humo-prod.mjs
 * Requiere POSTGRES_PASSWORD en env o lo lee de `railway variables` vía hijo.
 * No imprime sids ni contraseñas.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";

const BASE = "https://plataforma.vinculaterritorio.cl/api/v1";
const OPP = "7f51be85-c86f-41c5-a014-61d4815bfe36";
const UNIV = {
  identityId: "64426302-eb1f-4f4b-b06b-4cb986c39f58",
  orgId: "de300000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};
const EMP = {
  identityId: "4493e4db-122c-480e-823c-d57515a092d2",
  orgId: "179fd12a-a480-486b-85d8-b176aca39aab",
  role: "representante_empresarial",
};

function password() {
  if (process.env.POSTGRES_PASSWORD) return process.env.POSTGRES_PASSWORD;
  const out = execFileSync("railway", ["variables", "--service", "Postgres", "--kv"], {
    encoding: "utf8",
  });
  const line = out.split(/\r?\n/).find((l) => l.startsWith("POSTGRES_PASSWORD="));
  if (!line) throw new Error("sin POSTGRES_PASSWORD");
  return line.slice("POSTGRES_PASSWORD=".length);
}

function mint(identityId, orgId, role, databaseUrl) {
  const r = spawnSync(
    "node",
    ["--import", "tsx", "src/tools/acunar-sesion.cli.ts", identityId, orgId, role],
    {
      cwd: join(process.cwd(), "apps/api"),
      env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: "development" },
      encoding: "utf8",
    },
  );
  const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const sid = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^[a-f0-9]{64}$/i.test(l));
  if (!sid) throw new Error(`no sid: ${text.slice(0, 400)}`);
  return sid;
}

async function api(path, sid, { method = "GET", body } = {}) {
  const headers = { Cookie: `vt_sid=${sid}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text: text.slice(0, 300) };
}

const pw = password();
const port = process.env.VT_TUNNEL_PORT || "55992";
const databaseUrl = `postgresql://postgres:${encodeURIComponent(pw)}@127.0.0.1:${port}/vt`;
const sidU = mint(UNIV.identityId, UNIV.orgId, UNIV.role, databaseUrl);
const sidE = mint(EMP.identityId, EMP.orgId, EMP.role, databaseUrl);

const sessionU = await api("/session", sidU);
const sessionE = await api("/session", sidE);
console.log(`sessionUniv=${sessionU.status} sessionEmp=${sessionE.status}`);

let programs = await api("/internships/programs", sidU);
console.log(`programs=${programs.status}`);
let programId = Array.isArray(programs.json) && programs.json[0]?.id;
if (!programId) {
  const created = await api("/internships/programs", sidU, {
    method: "POST",
    body: { name: "Humo M07 B", level: "profesional" },
  });
  console.log(`programCreate=${created.status} ${created.text}`);
  programId = created.json?.id;
}

const enroll = await api("/internships/students", sidU, {
  method: "POST",
  body: {
    fullName: "Humo M07 Estudiante",
    programId,
    period: "2026-2",
    consentConfirmed: true,
  },
});
console.log(`enroll=${enroll.status} ${enroll.text}`);
const enrollmentId = enroll.json?.id;

const applyU = await api(`/internships/opportunities/${OPP}/applications`, sidU, {
  method: "POST",
  body: { enrollmentId, motivation: "Humo plan M07 Modo B" },
});
console.log(`applyUniv=${applyU.status} ${applyU.text}`);

const applyE = await api(`/internships/opportunities/${OPP}/applications`, sidE, {
  method: "POST",
  body: { enrollmentId, motivation: "no debe" },
});
console.log(`applyEmp=${applyE.status} ${applyE.text}`);

const ok =
  sessionU.status === 200 &&
  sessionE.status === 200 &&
  applyU.status === 201 &&
  applyE.status === 403;

const report = [
  `health_commit=dc3b9eb7`,
  `sessionUniv=${sessionU.status}`,
  `sessionEmp=${sessionE.status}`,
  `programId=${programId ?? "none"}`,
  `enroll=${enroll.status}`,
  `applyUniv=${applyU.status}`,
  `applyEmp=${applyE.status}`,
  `veredicto=${ok ? "OK" : "PARCIAL"}`,
  `sha256_sidU=${createHash("sha256").update(sidU).digest("hex").slice(0, 12)}`,
].join("\n");

const out = join(process.cwd(), "gobernanza/evidencia/m07-conexion-b/HUMO_PROD.txt");
writeFileSync(out, report + "\n", "utf8");
console.log(report);
process.exit(ok ? 0 : 1);
