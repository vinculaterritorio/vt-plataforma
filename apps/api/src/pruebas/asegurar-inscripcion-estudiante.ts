/**
 * B2 · D14: la 0131 exige inscripción 'disponible' con consentimiento para
 * INSERT en internship_application. Las suites que siembran postulaciones
 * por SQL usan este helper antes del alta.
 */
import { randomUUID } from "node:crypto";
import type { MigradorConTenant } from "./migrador-con-tenant";

export async function asegurarInscripcionEstudiante(
  migrador: MigradorConTenant,
  orgUniversidad: string,
  personId: string,
  identityId: string,
  period = "2027-1",
): Promise<string> {
  const existentes = await migrador.comoOrgEIdentidad<{ id: string }>(
    orgUniversidad,
    identityId,
    `SELECT id FROM student_enrollment
      WHERE organization_id = $1 AND person_id = $2 AND period = $3
        AND status = 'disponible' AND consent_recorded_at IS NOT NULL
      LIMIT 1`,
    [orgUniversidad, personId, period],
  );
  if (existentes.rows[0]?.id) return existentes.rows[0].id;

  const programas = await migrador.comoOrgEIdentidad<{ id: string }>(
    orgUniversidad,
    identityId,
    `SELECT id FROM academic_program
      WHERE organization_id = $1 AND status = 'activa' ORDER BY created_at LIMIT 1`,
    [orgUniversidad],
  );
  let programId = programas.rows[0]?.id;
  if (!programId) {
    programId = randomUUID();
    await migrador.comoOrgEIdentidad(
      orgUniversidad,
      identityId,
      `INSERT INTO academic_program (id, organization_id, name, level, status, created_by)
       VALUES ($1, $2, $3, 'profesional', 'activa', $4)`,
      [programId, orgUniversidad, `Carrera prueba ${programId.slice(0, 8)}`, identityId],
    );
  }

  const enrollmentId = randomUUID();
  await migrador.comoOrgEIdentidad(
    orgUniversidad,
    identityId,
    `INSERT INTO student_enrollment
       (id, organization_id, person_id, program_id, period, status,
        consent_recorded_by, consent_recorded_at, created_by)
     VALUES ($1, $2, $3, $4, $5, 'disponible', $6, now(), $6)
     ON CONFLICT (organization_id, person_id, program_id, period) DO UPDATE
       SET status = 'disponible',
           consent_recorded_by = EXCLUDED.consent_recorded_by,
           consent_recorded_at = now(),
           withdrawn_at = NULL
     RETURNING id`,
    [enrollmentId, orgUniversidad, personId, programId, period, identityId],
  );
  const fila = await migrador.comoOrgEIdentidad<{ id: string }>(
    orgUniversidad,
    identityId,
    `SELECT id FROM student_enrollment
      WHERE organization_id = $1 AND person_id = $2 AND program_id = $3 AND period = $4`,
    [orgUniversidad, personId, programId, period],
  );
  return fila.rows[0]!.id;
}
