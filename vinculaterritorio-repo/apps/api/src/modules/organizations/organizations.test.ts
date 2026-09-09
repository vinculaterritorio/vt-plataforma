/**
 * Tests de R-3: alta de organizaciones. Mismo body que OpenAPI / Nest / web.
 * Nombres y abreviaturas únicos por corrida (sin literales fijos).
 */
import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { closePool, withTx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import {
  crearOrganizacion,
  listarOrganizaciones,
  obtenerOrganizacion,
  actualizarOrganizacion,
  type CreateOrganizationInput,
  type OrganizationDto,
} from "./organizations.service";
import { Pool } from "pg";

const adminCtx: RequestContext = {
  requestId: "req-admin",
  correlationId: "corr-admin",
  identityId: "11111111-1111-1111-1111-111111111111",
  membershipId: "22222222-2222-2222-2222-222222222222",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
  scope: [],
};

function uniqueInput(overrides: Partial<CreateOrganizationInput> = {}): CreateOrganizationInput {
  const token = randomBytes(4).toString("hex").toUpperCase();
  return {
    name: `Org ${token}`,
    kind: "empresa",
    abbreviation: token.slice(0, 4),
    region: "Ñuble",
    ...overrides,
  };
}

let migrator: Pool;
const createdIds: string[] = [];

function track(org: OrganizationDto): OrganizationDto {
  createdIds.push(org.id);
  return org;
}

describe("R-3 Organizations CRUD", () => {
  beforeAll(async () => {
    migrator = new Pool({
      connectionString: process.env.DATABASE_MIGRATION_URL,
      max: 1,
    });
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await migrator.query(`DELETE FROM audit_event WHERE organization_id = ANY($1::uuid[])`, [
        createdIds,
      ]);
      await migrator.query(`DELETE FROM organization WHERE id = ANY($1::uuid[])`, [createdIds]);
    }
    await migrator.end();
    await closePool();
  });

  describe("POST /admin/organizations — crear organización", () => {
    it("(1) crea organización válida y persiste fila en PG", async () => {
      const input = uniqueInput({ description: "Centro de educación superior", kind: "universidad" });
      const org = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, input)));

      expect(org.id).toMatch(/^[0-9a-f-]{36}$/i);
      expect(org.name).toBe(input.name);
      expect(org.kind).toBe("universidad");
      expect(org.abbreviation).toBe(input.abbreviation);
      expect(org.region).toBe(input.region);
      expect(org.description).toBe(input.description);
      expect(org).toHaveProperty("createdAt");

      const row = await migrator.query(
        `SELECT legal_name, name, kind, abbreviation, region FROM organization WHERE id = $1`,
        [org.id],
      );
      expect(row.rows[0]?.legal_name).toBe(input.name);
      expect(row.rows[0]?.name).toBe(input.name);
      expect(row.rows[0]?.kind).toBe("universidad");
      const members = await migrator.query(
        `SELECT count(*)::int AS n FROM membership WHERE organization_id = $1`,
        [org.id],
      );
      expect(members.rows[0]?.n).toBe(0);
    });

    it("(1b) kind gore → 400, sin fila", async () => {
      const input = uniqueInput({ kind: "gore" });
      await expect(withTx((tx) => crearOrganizacion(tx, adminCtx, input))).rejects.toMatchObject({
        code: ErrorCodes.VALIDATION_FAILED,
      });
      const row = await migrator.query(`SELECT 1 FROM organization WHERE name = $1`, [input.name]);
      expect(row.rowCount).toBe(0);
    });

    it("(2) rechaza nombre vacío (400)", async () => {
      await expect(
        withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ name: "   " }))),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it("(3) rechaza abreviatura muy corta (400)", async () => {
      await expect(
        withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ abbreviation: "X" }))),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it("(4) rechaza abreviatura muy larga (> 4 chars) (400)", async () => {
      await expect(
        withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ abbreviation: "TOOLONG" }))),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it("(5) rechaza abreviatura con minúsculas (400)", async () => {
      await expect(
        withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ abbreviation: "Abc1" }))),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it("(6) rechaza nombre duplicado (409)", async () => {
      const first = uniqueInput();
      track(await withTx((tx) => crearOrganizacion(tx, adminCtx, first)));
      const second = uniqueInput({ name: first.name });
      await expect(withTx((tx) => crearOrganizacion(tx, adminCtx, second))).rejects.toMatchObject({
        code: ErrorCodes.CONFLICT,
      });
    });

    it("(7) rechaza abbreviation duplicada (409)", async () => {
      const first = uniqueInput();
      track(await withTx((tx) => crearOrganizacion(tx, adminCtx, first)));
      const second = uniqueInput({ abbreviation: first.abbreviation });
      await expect(withTx((tx) => crearOrganizacion(tx, adminCtx, second))).rejects.toMatchObject({
        code: ErrorCodes.CONFLICT,
      });
    });

    it("(8) rechaza región vacía (400)", async () => {
      await expect(
        withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ region: "" }))),
      ).rejects.toBeInstanceOf(DomainError);
    });

    it("(9) acepta descripción opcional", async () => {
      const org = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      expect(org.description).toBeNull();
    });
  });

  describe("GET /admin/organizations — listar organizaciones", () => {
    it("(10) lista organizaciones con paginación default", async () => {
      const result = await withTx((tx) => listarOrganizaciones(tx, 0, 20));
      expect(result).toHaveProperty("organizations");
      expect(result).toHaveProperty("total");
      expect(Array.isArray(result.organizations)).toBe(true);
      expect(typeof result.total).toBe("number");
    });

    it("(11) respeta parámetros de paginación", async () => {
      const result = await withTx((tx) => listarOrganizaciones(tx, 0, 5));
      expect(result.organizations.length).toBeLessThanOrEqual(5);
    });

    it("(12) limita take a máximo 100", async () => {
      const result = await withTx((tx) => listarOrganizaciones(tx, 0, 500));
      expect(result.organizations.length).toBeLessThanOrEqual(100);
    });

    it("(13) filtra por región si se proporciona", async () => {
      const result = await withTx((tx) => listarOrganizaciones(tx, 0, 100, "Ñuble"));
      result.organizations.forEach((org) => {
        expect(org.region).toBe("Ñuble");
      });
    });
  });

  describe("GET /admin/organizations/:id — obtener detalles", () => {
    it("(14) obtiene detalles de organización existente", async () => {
      const input = uniqueInput();
      const created = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, input)));
      const detail = await withTx((tx) => obtenerOrganizacion(tx, created.id));
      expect(detail.id).toBe(created.id);
      expect(detail.name).toBe(input.name);
      expect(detail.kind).toBe(input.kind);
      expect(detail).toHaveProperty("members");
      expect(Array.isArray(detail.members)).toBe(true);
    });

    it("(15) lanza 404 para organización inexistente", async () => {
      await expect(
        withTx((tx) => obtenerOrganizacion(tx, "99999999-9999-9999-9999-999999999999")),
      ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    });
  });

  describe("PATCH /admin/organizations/:id — actualizar", () => {
    it("(16) actualiza nombre válido", async () => {
      const org = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      const renamed = `Org ${randomBytes(4).toString("hex").toUpperCase()}`;
      const updated = await withTx((tx) => actualizarOrganizacion(tx, org.id, { name: renamed }));
      expect(updated.name).toBe(renamed);
      expect(updated.abbreviation).toBe(org.abbreviation);
      expect(updated.region).toBe(org.region);
      expect(updated.kind).toBe(org.kind);
    });

    it("(17) actualiza abreviatura válida", async () => {
      const org = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      const abbr = randomBytes(2).toString("hex").toUpperCase().slice(0, 4);
      const updated = await withTx((tx) => actualizarOrganizacion(tx, org.id, { abbreviation: abbr }));
      expect(updated.abbreviation).toBe(abbr);
    });

    it("(18) actualiza descripción", async () => {
      const org = track(
        await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput({ description: "original" }))),
      );
      const updated = await withTx((tx) =>
        actualizarOrganizacion(tx, org.id, { description: "Nueva descripción" }),
      );
      expect(updated.description).toBe("Nueva descripción");
    });

    it("(19) no cambia la región al actualizar el nombre", async () => {
      const org = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      const renamed = `Org ${randomBytes(4).toString("hex").toUpperCase()}`;
      const updated = await withTx((tx) => actualizarOrganizacion(tx, org.id, { name: renamed }));
      expect(updated.region).toBe(org.region);
    });

    it("(20) rechaza nombre duplicado al actualizar (409)", async () => {
      const org1 = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      const org2 = track(await withTx((tx) => crearOrganizacion(tx, adminCtx, uniqueInput())));
      await expect(
        withTx((tx) => actualizarOrganizacion(tx, org2.id, { name: org1.name })),
      ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    });

    it("(21) lanza 404 para organización inexistente", async () => {
      await expect(
        withTx((tx) =>
          actualizarOrganizacion(tx, "88888888-8888-8888-8888-888888888888", {
            name: `Org ${randomBytes(4).toString("hex").toUpperCase()}`,
          }),
        ),
      ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    });
  });
});
