/**
 * OrganizationsService — R-3 Alta de organizaciones
 * Requisitos: VT-TST-VS01-026, ADR-026 multi-tenancy, ADR-042 RLS
 * Reglas inviolables:
 *  - Toda query corre bajo admin context (app.role = 'admin')
 *  - Tabla organization tiene RLS admin_only_org
 *  - name y abbreviation son UNIQUE a nivel BD
 */

import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { isOrgKind, type OrgKind } from "../../db/platform-admin.repository";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);
const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

const ORG_SELECT = `id, legal_name, kind, name, abbreviation, region, description, created_at, updated_at`;

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && "code" in err && (err as { code: string }).code === "23505");
}

/** DTO de organización para responses. */
export interface OrganizationDto {
  id: string;
  name: string;
  kind: OrgKind | string;
  abbreviation: string;
  region: string;
  description?: string | null;
  createdAt: string;
  updatedAt?: string;
  membersCount?: number;
}

/** DTO de miembro de organización. */
export interface OrganizationMemberDto {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  joinedAt: string;
}

/** Response de detalle de organización. */
export interface OrganizationDetailDto extends OrganizationDto {
  members: OrganizationMemberDto[];
}

/** Request de creación de organización. Un solo JSON: OpenAPI = Nest = web = tests. */
export interface CreateOrganizationInput {
  name: string;
  kind: OrgKind | string;
  abbreviation: string;
  region: string;
  description?: string;
}

/** Request de actualización. */
export interface UpdateOrganizationInput {
  name?: string;
  abbreviation?: string;
  description?: string;
}

/** Response paginada. */
export interface PaginatedOrgResponse {
  organizations: OrganizationDto[];
  total: number;
}

/**
 * Valida que la abreviatura sea 2-4 caracteres y esté en mayúsculas.
 */
function validarAbreviatura(abbr: string): void {
  if (!abbr || abbr.length < 2 || abbr.length > 4) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "Abreviatura debe tener entre 2 y 4 caracteres.",
    );
  }
  if (!/^[A-Z0-9]+$/.test(abbr)) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "Abreviatura solo puede contener mayúsculas y números.",
    );
  }
}

function validarKind(kind: string): asserts kind is OrgKind {
  if (!isOrgKind(kind)) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "El tipo debe ser universidad, empresa, estado u operador. No se inventan roles.",
    );
  }
}

/**
 * Valida entrada de creación.
 */
function validarCreacion(input: CreateOrganizationInput): void {
  const name = String(input.name ?? "").trim();
  const abbreviation = String(input.abbreviation ?? "").trim();
  const region = String(input.region ?? "").trim();
  const kind = String(input.kind ?? "").trim();

  if (name.length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "Indica el nombre legal de la organización.",
    );
  }

  if (name.length < 2 || name.length > 255) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "El nombre debe tener entre 2 y 255 caracteres.",
    );
  }

  validarKind(kind);

  if (abbreviation.length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La abreviatura es requerida (2 a 4 caracteres, mayúsculas y números).",
    );
  }

  validarAbreviatura(abbreviation);

  if (region.length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "Indica la región de operación.",
    );
  }

  if (input.description && input.description.length > 1000) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La descripción no puede exceder 1000 caracteres.",
    );
  }
}

/**
 * Convierte fila de BD a DTO.
 */
function rowToDto(row: Row): OrganizationDto {
  const createdAt = row.created_at instanceof Date
    ? row.created_at.toISOString()
    : String(row.created_at);
  const dto: OrganizationDto = {
    id: String(row.id),
    name: String(row.name ?? row.legal_name ?? ""),
    kind: String(row.kind),
    abbreviation: row.abbreviation == null ? "" : String(row.abbreviation),
    region: row.region == null ? "" : String(row.region),
    description: row.description ? String(row.description) : null,
    createdAt,
  };
  if (row.updated_at) {
    dto.updatedAt = row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at);
  }
  if (row.members_count != null) {
    dto.membersCount = n(row.members_count);
  }
  return dto;
}

/**
 * Crea una nueva organización.
 * Validaciones: name/abbreviation únicos, region válido, etc.
 * Lanza: 400 (validación), 409 (duplicado)
 */
export async function crearOrganizacion(
  tx: Tx,
  ctx: RequestContext,
  input: CreateOrganizationInput,
): Promise<OrganizationDto> {
  void ctx;
  validarCreacion(input);
  const name = input.name.trim();
  const kind = String(input.kind).trim();
  const abbreviation = input.abbreviation.trim();
  const region = input.region.trim();
  const description = input.description?.trim() ? input.description.trim() : null;

  const nameExists = rows(
    await tx.query(
      `SELECT 1 FROM organization
        WHERE LOWER(COALESCE(name, legal_name)) = LOWER($1)`,
      [name],
    ),
  );
  if (nameExists.length > 0) {
    throw new DomainError(
      ErrorCodes.CONFLICT,
      "Ya existe una organización con ese nombre.",
    );
  }

  const abbrExists = rows(
    await tx.query(
      `SELECT 1 FROM organization WHERE LOWER(abbreviation) = LOWER($1)`,
      [abbreviation],
    ),
  );
  if (abbrExists.length > 0) {
    throw new DomainError(
      ErrorCodes.CONFLICT,
      "Esa abreviatura ya está en uso.",
    );
  }

  try {
    const result = rows(
      await tx.query(
        `INSERT INTO organization (legal_name, kind, name, abbreviation, region, description, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         RETURNING ${ORG_SELECT}`,
        [name, kind, name, abbreviation, region, description],
      ),
    );

    if (result.length === 0) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "La organización no pudo crearse.",
      );
    }

    return rowToDto(result[0]!);
  } catch (err) {
    if (err instanceof DomainError) throw err;
    if (isUniqueViolation(err)) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ya existe una organización con ese nombre o esa abreviatura.",
      );
    }
    throw err;
  }
}

/**
 * Lista organizaciones con paginación y filtro opcional por región.
 */
export async function listarOrganizaciones(
  tx: Tx,
  skip: number = 0,
  take: number = 20,
  region?: string,
): Promise<PaginatedOrgResponse> {
  // Validar paginación
  const validSkip = Math.max(0, skip);
  const validTake = Math.max(1, Math.min(take, 100)); // max 100

  // Contar total
  let countQuery = "SELECT COUNT(*)::int AS n FROM organization";
  const countParams: unknown[] = [];

  if (region) {
    countQuery += " WHERE region = $1";
    countParams.push(region);
  }

  const totalRes = rows(await tx.query(countQuery, countParams))[0];
  const total = n(totalRes?.n);

  // Listar con filtro
  let listQuery = `
    SELECT
      o.id, o.legal_name, o.kind, COALESCE(o.name, o.legal_name) AS name,
      o.abbreviation, o.region, o.description,
      o.created_at, o.updated_at,
      COUNT(DISTINCT m.id) FILTER (WHERE m.status = 'active')::int AS members_count
    FROM organization o
    LEFT JOIN membership m ON m.organization_id = o.id
  `;

  const listParams: unknown[] = [];
  if (region) {
    listQuery += " WHERE o.region = $1";
    listParams.push(region);
  }

  listQuery += ` GROUP BY o.id
    ORDER BY o.name ASC
    LIMIT $${listParams.length + 1} OFFSET $${listParams.length + 2}`;
  listParams.push(validTake, validSkip);

  const orgsRes = rows(await tx.query(listQuery, listParams));

  return {
    organizations: orgsRes.map(rowToDto),
    total,
  };
}

/**
 * Obtiene detalles de una organización incluyendo sus miembros.
 * Lanza: 404 si no existe
 */
export async function obtenerOrganizacion(
  tx: Tx,
  orgId: string,
): Promise<OrganizationDetailDto> {
  // Obtener org
  const orgRes = rows(
    await tx.query(
      `SELECT ${ORG_SELECT}
       FROM organization
       WHERE id = $1`,
      [orgId],
    ),
  );

  if (orgRes.length === 0) {
    throw new DomainError(
      ErrorCodes.NOT_FOUND,
      "Organización no encontrada.",
    );
  }

  const org = orgRes[0]!;

  // Obtener miembros activos
  const membersRes = rows(
    await tx.query(
      `SELECT
         m.id, p.full_name AS name, ai.email, m.role, m.status, m.valid_from
       FROM membership m
       JOIN vt_identity vi ON vi.id = m.vt_identity_id
       JOIN person p ON p.id = vi.person_id
       LEFT JOIN authentication_identity ai ON ai.vt_identity_id = vi.id AND ai.provider = 'auth0'
       WHERE m.organization_id = $1 AND m.status = 'active'
       ORDER BY m.valid_from ASC`,
      [orgId],
    ),
  );

  const members: OrganizationMemberDto[] = membersRes.map((m) => ({
    id: String(m.id),
    name: String(m.name),
    email: m.email ? String(m.email) : "",
    role: String(m.role),
    status: String(m.status),
    joinedAt: m.valid_from instanceof Date
      ? m.valid_from.toISOString()
      : String(m.valid_from),
  }));

  const orgDto = rowToDto(org);
  return {
    ...orgDto,
    members,
  };
}

/**
 * Actualiza metadatos de organización (name, abbreviation, description).
 * Restricción: region NO se puede cambiar (inmutable).
 * Lanza: 400 (validación), 404 (no existe), 409 (duplicado)
 */
export async function actualizarOrganizacion(
  tx: Tx,
  orgId: string,
  input: UpdateOrganizationInput,
): Promise<OrganizationDto> {
  // Obtener org actual
  const current = rows(
    await tx.query(
      `SELECT ${ORG_SELECT}
       FROM organization
       WHERE id = $1`,
      [orgId],
    ),
  );

  if (current.length === 0) {
    throw new DomainError(
      ErrorCodes.NOT_FOUND,
      "Organización no encontrada.",
    );
  }

  const org = current[0]!;

  // Validar campos actualizables
  const updates: Record<string, unknown> = {};

  if (input.name !== undefined) {
    if (input.name.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Nombre no puede estar vacío.",
      );
    }
    if (input.name.length > 255) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Nombre no puede exceder 255 caracteres.",
      );
    }

    // Verificar que no exista otro con ese name
    if (input.name !== org.name) {
      const exists = rows(
        await tx.query(
          `SELECT 1 FROM organization WHERE LOWER(name) = LOWER($1) AND id != $2`,
          [input.name, orgId],
        ),
      );
      if (exists.length > 0) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Ya existe una organización con ese nombre.",
        );
      }
    }

    updates.name = input.name;
    updates.legal_name = input.name; // Sincronizar legacy column
  }

  if (input.abbreviation !== undefined) {
    validarAbreviatura(input.abbreviation);

    // Verificar que no exista otro con esa abbreviation
    if (input.abbreviation !== org.abbreviation) {
      const exists = rows(
        await tx.query(
          `SELECT 1 FROM organization WHERE LOWER(abbreviation) = LOWER($1) AND id != $2`,
          [input.abbreviation, orgId],
        ),
      );
      if (exists.length > 0) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Esa abreviatura ya está en uso.",
        );
      }
    }

    updates.abbreviation = input.abbreviation;
  }

  if (input.description !== undefined) {
    if (input.description && input.description.length > 1000) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Descripción no puede exceder 1000 caracteres.",
      );
    }
    updates.description = input.description || null;
  }

  // Si no hay cambios, retornar actual
  if (Object.keys(updates).length === 0) {
    return rowToDto(org);
  }

  // Actualizar
  const cols = Object.keys(updates);
  const setClauses = cols.map((col, i) => `${col} = $${i + 1}`).join(", ");
  const params = [...Object.values(updates), orgId, "now()"];

  const updateQuery = `
    UPDATE organization
    SET ${setClauses}, updated_at = NOW()
    WHERE id = $${cols.length + 1}
    RETURNING ${ORG_SELECT}
  `;

  let result: Row[];
  try {
    result = rows(await tx.query(updateQuery, params.slice(0, -1)));
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ya existe una organización con ese nombre o esa abreviatura.",
      );
    }
    throw err;
  }

  if (result.length === 0) {
    throw new DomainError(
      ErrorCodes.NOT_FOUND,
      "Organización no encontrada.",
    );
  }

  return rowToDto(result[0]!);
}
