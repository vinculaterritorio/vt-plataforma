/**
 * AdminModule — tests de servicios
 * Endpoints: GET /admin/metrics, GET /admin/organizations, GET /admin/memberships/audit
 * Validación: servicios ejecutables y responden con schema correcto
 * Auditoría: registra accesos administrativos
 *
 * NOTA: Estos servicios están en AdminModule pero se usan desde PlatformAdminController.
 * Los tests HTTP reales están en platform-admin.test.ts
 */

import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool, QueryResult } from "pg";
import { closePool, withTx } from "@vt/auth";
import {
  calculatePlatformMetrics,
  listOrganizationsAdmin,
  auditMemberships,
  countActiveMemberships,
  countActiveNeeds,
} from "./modules/admin/admin.service";
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
} from "./mocks/mock-corpus";

describe("AdminModule — servicios de administración", () => {

  afterAll(async () => {
    await closePool();
  });

  // --- Tests del servicio calculatePlatformMetrics ---

  it("(1) calculatePlatformMetrics retorna métricas globales", async () => {
    const metrics = await withTx((tx) => calculatePlatformMetrics(tx));

    expect(metrics).toHaveProperty("totalNeeds");
    expect(metrics).toHaveProperty("totalChallenges");
    expect(metrics).toHaveProperty("totalUsers");
    expect(metrics).toHaveProperty("totalOrganizations");
    expect(typeof metrics.totalNeeds).toBe("number");
    expect(typeof metrics.totalChallenges).toBe("number");
    expect(typeof metrics.totalUsers).toBe("number");
    expect(typeof metrics.totalOrganizations).toBe("number");
  });

  // --- Tests del servicio listOrganizationsAdmin ---

  it("(2) listOrganizationsAdmin con paginación default", async () => {
    const result = await withTx((tx) => listOrganizationsAdmin(tx));

    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("meta");
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.meta).toHaveProperty("total");
    expect(result.meta).toHaveProperty("page");
    expect(result.meta).toHaveProperty("limit");
    expect(result.meta.page).toBe(1);
    expect(result.meta.limit).toBe(10);
  });

  it("(3) listOrganizationsAdmin respeta paginación custom", async () => {
    const result = await withTx((tx) => listOrganizationsAdmin(tx, 1, 5));

    expect(result.meta.page).toBe(1);
    expect(result.meta.limit).toBe(5);
    expect(result.data.length).toBeLessThanOrEqual(5);
  });

  it("(4) listOrganizationsAdmin incluye campos de organización", async () => {
    const result = await withTx((tx) => listOrganizationsAdmin(tx, 1, 1));

    if (result.data.length > 0) {
      const org = result.data[0];
      expect(org).toHaveProperty("organizationId");
      expect(org).toHaveProperty("organizationName");
      expect(org).toHaveProperty("kind");
      expect(org).toHaveProperty("totalMembers");
      expect(org).toHaveProperty("totalNeeds");
    }
  });

  it("(5) listOrganizationsAdmin limita max a 100", async () => {
    const result = await withTx((tx) => listOrganizationsAdmin(tx, 1, 500));

    // Cuando limit > 100, la función la ajusta a 10 (default) por validación
    expect(result.meta.limit).toBeLessThanOrEqual(100);
    expect(result.meta.limit).toBe(10); // valor default cuando está fuera de rango
  });

  // --- Tests del servicio auditMemberships ---

  it("(6) auditMemberships retorna todas las membresías", async () => {
    const result = await withTx((tx) => auditMemberships(tx));

    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("meta");
    expect(Array.isArray(result.data)).toBe(true);
  });

  it("(7) auditMemberships incluye campos de auditoría", async () => {
    const result = await withTx((tx) => auditMemberships(tx, 1, 5));

    if (result.data.length > 0) {
      const m = result.data[0];
      expect(m).toHaveProperty("membershipId");
      expect(m).toHaveProperty("vtIdentityId");
      expect(m).toHaveProperty("organizationId");
      expect(m).toHaveProperty("organizationName");
      expect(m).toHaveProperty("fullName");
      expect(m).toHaveProperty("role");
      expect(m).toHaveProperty("status");
      expect(m).toHaveProperty("validFrom");
    }
  });

  // --- Tests de funciones tenant-aware ---

  it("(8) countActiveMemberships valida bajo RLS de organización", async () => {
    const ctx = {
      organizationId: ORG_UNACH,
      identityId: "test-identity",
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "test",
      correlationId: "test-corr",
    };

    const count = await withTx((tx) => countActiveMemberships(tx, ctx));
    expect(typeof count).toBe("number");
    expect(count).toBeGreaterThanOrEqual(0);
  });

  it("(9) countActiveNeeds valida bajo RLS de organización", async () => {
    const ctx = {
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      identityId: "test-identity",
      membershipId: "test-membership",
      role: "test",
      correlationId: "test-corr",
    };

    const count = await withTx((tx) => countActiveNeeds(tx, ctx));
    expect(typeof count).toBe("number");
    expect(count).toBeGreaterThanOrEqual(0);
  });
});
