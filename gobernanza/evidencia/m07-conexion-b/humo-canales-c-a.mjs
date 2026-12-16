/**
 * Humo #479 Modo C y #480 Modo A contra producción.
 * No imprime sids ni contraseñas.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";

const BASE = "https://plataforma.vinculaterritorio.cl/api/v1";
const ADMIN_ID = process.env.VT_ADMIN_ID || "760178fb-5a46-4604-849a-d24dc9c7ccec";
const EMP = {
  identityId: "4493e4db-122c-480e-823c-d57515a092d2",
  orgId: "179fd12a-a480-486b-85d8-b176aca39aab",
  role: "representante_empresarial",
};
const UNIV = {
  identityId: "64426302-eb1f-4f4b-b06b-4cb986c39f58",
  orgId: "de300000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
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
  const args = ["--import", "tsx", "src/tools/acunar-sesion.cli.ts", identityId];
  if (orgId) args.push(orgId, role);
  const r = spawnSync("node", args, {
    cwd: join(process.cwd(), "apps/api"),
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: "development" },
    encoding: "utf8",
  });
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
  return { status: res.status, json, text: text.slice(0, 220) };
}

const pw = password();
const port = process.env.VT_TUNNEL_PORT || "55995";
const databaseUrl = `postgresql://postgres:${encodeURIComponent(pw)}@127.0.0.1:${port}/vt`;
const sidA = mint(ADMIN_ID, null, null, databaseUrl);
const sidE = mint(EMP.identityId, EMP.orgId, EMP.role, databaseUrl);
const sidU = mint(UNIV.identityId, UNIV.orgId, UNIV.role, databaseUrl);

const health = await api("/health", sidA);
console.log("HEALTH", String(health.json?.commit || "").slice(0, 8));

// --- Modo C ---
let oppId = null;
const lista = await api("/internships/opportunities?limit=50", sidE);
const propia = Array.isArray(lista.json)
  ? lista.json.find((o) => o.organizationId === EMP.orgId)
  : null;
if (propia) {
  oppId = propia.id;
} else {
  const creada = await api("/internships/opportunities", sidE, {
    method: "POST",
    body: {
      kind: "practica",
      title: `Humo C ${Date.now()}`,
      hoursRequired: 160,
      durationWeeks: 4,
    },
  });
  console.log("CREATE_OPP", creada.status);
  if (creada.status !== 201) {
    console.error(creada.text);
    process.exit(1);
  }
  oppId = creada.json.id;
  const pub = await api(`/internships/opportunities/${oppId}/actions/publish`, sidE, {
    method: "POST",
    body: { applicationsCloseOn: "2030-12-31" },
  });
  console.log("PUBLISH", pub.status);
}

const reg = await api(`/internships/opportunities/${oppId}/actions/register-taken-student`, sidE, {
  method: "POST",
  body: {
    fullName: `Alumno Humo C ${Date.now()}`,
    startsOn: "2026-12-20",
  },
});
console.log("MODO_C_ON", reg.status, reg.json?.id ? "assignment" : reg.text);

await api("/admin/practicas/politicas", sidA, {
  method: "PATCH",
  body: { allowCompanyRegister: false },
});
const regOff = await api(
  `/internships/opportunities/${oppId}/actions/register-taken-student`,
  sidE,
  {
    method: "POST",
    body: { fullName: "No debe pasar", startsOn: "2026-12-21" },
  },
);
console.log("MODO_C_OFF", regOff.status, regOff.json?.error?.message || regOff.text);
await api("/admin/practicas/politicas", sidA, {
  method: "PATCH",
  body: { allowCompanyRegister: true },
});

// --- Modo A (default OFF) ---
// Asegurar inscripción de la persona de la identidad univ (D14/0141).
const ensureEnroll = spawnSync(
  "docker",
  [
    "run",
    "--rm",
    "-e",
    `PGPASSWORD=${pw}`,
    "postgres:18-alpine",
    "psql",
    `postgresql://postgres@host.docker.internal:${port}/vt`,
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `INSERT INTO student_enrollment
       (organization_id, person_id, program_id, period, status,
        consent_recorded_by, consent_recorded_at, created_by)
     SELECT 'de300000-0000-4000-8000-000000000001',
            vi.person_id,
            (SELECT id FROM academic_program
              WHERE organization_id = 'de300000-0000-4000-8000-000000000001'
                AND status = 'activa' LIMIT 1),
            '2026-2', 'disponible',
            '64426302-eb1f-4f4b-b06b-4cb986c39f58', now(),
            '64426302-eb1f-4f4b-b06b-4cb986c39f58'
       FROM vt_identity vi
      WHERE vi.id = '64426302-eb1f-4f4b-b06b-4cb986c39f58'
     ON CONFLICT DO NOTHING;`,
  ],
  { encoding: "utf8" },
);
console.log("ENROLL_ENSURE", ensureEnroll.status === 0 ? "ok" : (ensureEnroll.stderr || "").slice(0, 200));

const aOff = await api(`/internships/opportunities/${oppId}/applications`, sidU, {
  method: "POST",
  body: { channel: "student", motivation: "intento con flag off" },
});
console.log("MODO_A_OFF", aOff.status, aOff.json?.error?.message || aOff.text);

await api("/admin/practicas/politicas", sidA, {
  method: "PATCH",
  body: { allowStudentApply: true },
});
const aOn = await api(`/internships/opportunities/${oppId}/applications`, sidU, {
  method: "POST",
  body: { channel: "student", motivation: "camino feliz canal A" },
});
console.log("MODO_A_ON", aOn.status, Array.isArray(aOn.json) ? aOn.json.length : aOn.text);
await api("/admin/practicas/politicas", sidA, {
  method: "PATCH",
  body: { allowStudentApply: false },
});

const okC = reg.status === 201 && regOff.status === 403;
const okA = aOff.status === 403 && aOn.status === 201;
if (!okC || !okA) {
  console.error("FALLO humo C/A", { okC, okA });
  process.exit(1);
}
console.log("OK #479 #480");
