import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";

const BASE = "https://plataforma.vinculaterritorio.cl/api/v1";
const ADMIN_ID = process.env.VT_ADMIN_ID;
const UNIV = {
  identityId: "64426302-eb1f-4f4b-b06b-4cb986c39f58",
  orgId: "de300000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};
const OPP = "7f51be85-c86f-41c5-a014-61d4815bfe36";
const ENROLL = process.env.VT_ENROLL_ID || "";

function password() {
  if (process.env.POSTGRES_PASSWORD) return process.env.POSTGRES_PASSWORD;
  const out = execFileSync("railway", ["variables", "--service", "Postgres", "--kv"], { encoding: "utf8" });
  const line = out.split(/\r?\n/).find((l) => l.startsWith("POSTGRES_PASSWORD="));
  if (!line) throw new Error("sin POSTGRES_PASSWORD");
  return line.slice("POSTGRES_PASSWORD=".length);
}

function mint(identityId, orgId, role, databaseUrl) {
  const args = ["--import", "tsx", "src/tools/acunar-sesion.cli.ts", identityId];
  if (orgId) args.push(orgId, role);
  const r = spawnSync("node", args, {
    cwd: join(process.cwd(), "apps/api"),
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: "development" },
    encoding: "utf8",
  });
  const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const sid = text.split(/\r?\n/).map((l) => l.trim()).find((l) => /^[a-f0-9]{64}$/i.test(l));
  if (!sid) throw new Error(`no sid: ${text.slice(0, 400)}`);
  return sid;
}

async function api(path, sid, { method = "GET", body } = {}) {
  const headers = { Cookie: `vt_sid=${sid}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 200) };
}

const pw = password();
const port = process.env.VT_TUNNEL_PORT || "55995";
const databaseUrl = `postgresql://postgres:${encodeURIComponent(pw)}@127.0.0.1:${port}/vt`;
if (!ADMIN_ID) throw new Error("VT_ADMIN_ID requerido");
const sidA = mint(ADMIN_ID, null, null, databaseUrl);
const get = await api("/admin/practicas/politicas", sidA);
console.log("GET_POL", get.status, JSON.stringify(get.json));
if (get.status !== 200) process.exit(1);
const off = await api("/admin/practicas/politicas", sidA, { method: "PATCH", body: { allowUniversityApply: false } });
console.log("PATCH_OFF", off.status, off.json?.allowUniversityApply);
const sidU = mint(UNIV.identityId, UNIV.orgId, UNIV.role, databaseUrl);
const applyOff = await api(`/internships/opportunities/${OPP}/applications`, sidU, {
  method: "POST",
  body: { enrollmentId: ENROLL || "00000000-0000-4000-8000-000000000099" },
});
console.log("APPLY_OFF", applyOff.status, applyOff.json?.message || applyOff.json?.code || applyOff.text);
const on = await api("/admin/practicas/politicas", sidA, { method: "PATCH", body: { allowUniversityApply: true } });
console.log("PATCH_ON", on.status, on.json?.allowUniversityApply);
const health = await fetch(`${BASE}/health`).then((r) => r.json());
console.log("HEALTH", String(health.commit || "").slice(0, 8));
if (off.status !== 200 || on.status !== 200 || applyOff.status !== 403) {
  console.error("FALLO criterio #477");
  process.exit(1);
}
console.log("OK #477");
