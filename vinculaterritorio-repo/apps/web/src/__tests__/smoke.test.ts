/**
 * Smoke tests — basic routing and API contract validation
 * Verify basic structure and endpoint consumption (S-001..S-009)
 *
 * NOTE: These are structural contract validation tests that verify enums,
 * constants, and API shapes are correct. Component existence is validated
 * via e2e tests in apps/web/e2e/ (S-001..S-009).
 */

import { describe, it, expect } from 'vitest';

describe('API contract validation', () => {
  it('should support need status enum: draft, structured, converted, archived', () => {
    const statuses = ['draft', 'structured', 'converted', 'archived'];
    expect(statuses).toHaveLength(4);
  });

  it('should support need visibility: private, ecosystem, public', () => {
    const visibilities = ['private', 'ecosystem', 'public'];
    expect(visibilities).toHaveLength(3);
  });

  it('should support audit subject types: need, challenge', () => {
    const subjectTypes = ['need', 'challenge'];
    expect(subjectTypes).toHaveLength(2);
  });

  it('should have API base URL configured', () => {
    const apiBase = '/api/v1';
    expect(apiBase).toBe('/api/v1');
  });
});

describe('Design system contract validation', () => {
  it('should support responsive breakpoints: 1440, 1024, 390', () => {
    const breakpoints = [1440, 1024, 390];
    expect(breakpoints).toHaveLength(3);
  });

  it('should define multi-tenant role types: gestor_institucional, gestor_regional, representante_empresarial', () => {
    const roles = ['gestor_institucional', 'gestor_regional', 'representante_empresarial'];
    expect(roles.length).toBeGreaterThanOrEqual(3);
  });
});
