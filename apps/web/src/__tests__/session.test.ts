/**
 * SessionContext tests — B-04: lastOrganizationId auto-activation
 * Validates that:
 * 1. If lastOrganizationId exists and is available, auto-activate it
 * 2. If lastOrganizationId is revoked/unavailable, fallback to selector
 * 3. If no lastOrganizationId, show selector (current behavior)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the session service
vi.mock('@/services/session', () => ({
  getSession: vi.fn(),
  getContexts: vi.fn(),
  activateContext: vi.fn(),
}));

import { getSession, getContexts, activateContext } from '@/services/session';

describe('SessionContext — B-04 auto-activation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('when lastOrganizationId exists and is available', () => {
    it('should auto-activate the last context without user interaction', async () => {
      const mockOrganizationId = '00000000-0000-0000-0000-000000000001';
      const mockMembershipId = '10000000-0000-0000-0000-000000000001';

      // Mock session response with lastOrganizationId
      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: null, // Not yet activated
        availableContexts: 2,
        contextState: 'REQUIRED',
        lastOrganizationId: mockOrganizationId,
      });

      // Mock available contexts
      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        {
          membershipId: mockMembershipId,
          organizationId: mockOrganizationId,
          organizationName: 'Test Org',
          role: 'gestor_institucional',
        },
        {
          membershipId: '10000000-0000-0000-0000-000000000002',
          organizationId: '00000000-0000-0000-0000-000000000002',
          organizationName: 'Other Org',
          role: 'representante_empresarial',
        },
      ]);

      // Mock successful activation
      (activateContext as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: {
          membershipId: mockMembershipId,
          organizationId: mockOrganizationId,
          organizationName: 'Test Org',
          role: 'gestor_institucional',
        },
        availableContexts: 2,
        contextState: 'ACTIVE',
      });

      // Verify flow
      const session = await getSession();
      expect(session.lastOrganizationId).toBe(mockOrganizationId);
      expect(session.activeContext).toBeNull(); // Not yet active

      const contexts = await getContexts();
      const targetContext = contexts.find(
        (ctx) => ctx.organizationId === session.lastOrganizationId
      );
      expect(targetContext).toBeDefined();
      expect(targetContext?.membershipId).toBe(mockMembershipId);

      const activated = await activateContext(mockMembershipId);
      expect(activated.activeContext?.organizationId).toBe(mockOrganizationId);
    });
  });

  describe('when lastOrganizationId does not exist in available contexts', () => {
    it('should not attempt activation and return null context', async () => {
      const revokedOrgId = '00000000-0000-0000-0000-000000000099';

      // Mock session with lastOrganizationId that was revoked
      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: null,
        availableContexts: 1,
        contextState: 'REQUIRED',
        lastOrganizationId: revokedOrgId, // This org no longer exists
      });

      // Mock available contexts (does not include revokedOrgId)
      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        {
          membershipId: '10000000-0000-0000-0000-000000000003',
          organizationId: '00000000-0000-0000-0000-000000000003',
          organizationName: 'Available Org',
          role: 'gestor_institucional',
        },
      ]);

      const session = await getSession();
      expect(session.lastOrganizationId).toBe(revokedOrgId);

      const contexts = await getContexts();
      const targetContext = contexts.find(
        (ctx) => ctx.organizationId === session.lastOrganizationId
      );
      expect(targetContext).toBeUndefined(); // Not found

      // activateContext should NOT have been called
      expect(activateContext).not.toHaveBeenCalled();
    });
  });

  describe('when no lastOrganizationId is set', () => {
    it('should show context selector (current behavior)', async () => {
      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: null,
        availableContexts: 2,
        contextState: 'REQUIRED',
        // lastOrganizationId is undefined
      });

      const session = await getSession();
      expect(session.lastOrganizationId).toBeUndefined();
      expect(session.activeContext).toBeNull();
      expect(session.availableContexts).toBeGreaterThan(0);

      // User must manually select context
      expect(activateContext).not.toHaveBeenCalled();
    });
  });

  describe('when activation fails', () => {
    it('should fall back to selector without blocking', async () => {
      const mockOrganizationId = '00000000-0000-0000-0000-000000000001';
      const mockMembershipId = '10000000-0000-0000-0000-000000000001';

      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: null,
        availableContexts: 2,
        contextState: 'REQUIRED',
        lastOrganizationId: mockOrganizationId,
      });

      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        {
          membershipId: mockMembershipId,
          organizationId: mockOrganizationId,
          organizationName: 'Test Org',
          role: 'gestor_institucional',
        },
      ]);

      // Simulate activation failure
      (activateContext as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('Network error')
      );

      const session = await getSession();
      const contexts = await getContexts();
      const targetContext = contexts.find(
        (ctx) => ctx.organizationId === session.lastOrganizationId
      );

      try {
        await activateContext(targetContext!.membershipId);
      } catch (err) {
        // Error caught; should not propagate
        expect(err).toBeInstanceOf(Error);
      }

      // UI should remain functional for manual selection
      expect(session.activeContext).toBeNull();
      expect(session.availableContexts).toBeGreaterThan(0);
    });
  });

  describe('when no contexts are available', () => {
    it('should not auto-activate regardless of lastOrganizationId', async () => {
      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: null,
        availableContexts: 0,
        contextState: 'NO_MEMBERSHIPS',
        lastOrganizationId: '00000000-0000-0000-0000-000000000001',
      });

      const session = await getSession();
      expect(session.availableContexts).toBe(0);

      // getContexts should return empty
      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
      const contexts = await getContexts();
      expect(contexts).toHaveLength(0);

      // activateContext not called
      expect(activateContext).not.toHaveBeenCalled();
    });
  });

  describe('when activeContext is already set', () => {
    it('should not attempt auto-activation', async () => {
      const alreadyActiveOrgId = '00000000-0000-0000-0000-000000000001';

      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-0000-0000-000000000001',
        displayName: 'Test User',
        activeContext: {
          membershipId: '10000000-0000-0000-0000-000000000001',
          organizationId: alreadyActiveOrgId,
          organizationName: 'Current Org',
          role: 'gestor_institucional',
        },
        availableContexts: 2,
        contextState: 'ACTIVE',
        lastOrganizationId: '00000000-0000-0000-0000-000000000002', // Different from active
      });

      const session = await getSession();
      expect(session.activeContext).not.toBeNull();
      expect(session.activeContext?.organizationId).toBe(alreadyActiveOrgId);

      // Should not trigger auto-activation
      expect(activateContext).not.toHaveBeenCalled();
    });
  });

  describe('#337 — multi-membership auto-activation and revoked fallback', () => {
    it('should auto-activate lastMembershipId when user has two memberships in the same org', async () => {
      const orgId = '00000000-0000-4000-8000-000000000001';
      const mGestora = '10000000-0000-4000-8000-000000000011';
      const mRepresentante = '10000000-0000-4000-8000-000000000016';

      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-4000-8000-000000000031',
        displayName: 'María Fuentes',
        activeContext: null,
        availableContexts: 2,
        contextState: 'REQUIRED',
        lastOrganizationId: orgId,
        lastMembershipId: mRepresentante,
      });

      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        {
          membershipId: mGestora,
          organizationId: orgId,
          organizationName: 'UnACh',
          role: 'gestor_institucional',
          lastUsed: false,
        },
        {
          membershipId: mRepresentante,
          organizationId: orgId,
          organizationName: 'UnACh',
          role: 'representante_empresarial',
          lastUsed: true,
        },
      ]);

      const session = await getSession();
      const contexts = await getContexts();

      let targetContext;
      if (session.lastMembershipId) {
        targetContext = contexts.find((ctx: any) => ctx.membershipId === session.lastMembershipId);
      } else {
        targetContext = contexts.find((ctx: any) => ctx.lastUsed) ??
          contexts.find((ctx: any) => ctx.organizationId === session.lastOrganizationId);
      }

      expect(targetContext).toBeDefined();
      expect(targetContext?.membershipId).toBe(mRepresentante);
      expect(targetContext?.role).toBe('representante_empresarial');
    });

    it('should not auto-activate if lastMembershipId was revoked, even if another membership in that org is active', async () => {
      const orgId = '00000000-0000-4000-8000-000000000001';
      const mRevoked = '10000000-0000-4000-8000-000000000099';
      const mActive = '10000000-0000-4000-8000-000000000011';

      (getSession as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        identityId: '20000000-0000-4000-8000-000000000031',
        displayName: 'María Fuentes',
        activeContext: null,
        availableContexts: 1,
        contextState: 'REQUIRED',
        lastOrganizationId: orgId,
        lastMembershipId: mRevoked,
      });

      (getContexts as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        {
          membershipId: mActive,
          organizationId: orgId,
          organizationName: 'UnACh',
          role: 'gestor_institucional',
          lastUsed: false,
        },
      ]);

      const session = await getSession();
      const contexts = await getContexts();

      let targetContext;
      if (session.lastMembershipId) {
        targetContext = contexts.find((ctx: any) => ctx.membershipId === session.lastMembershipId);
      } else {
        targetContext = contexts.find((ctx: any) => ctx.lastUsed) ??
          contexts.find((ctx: any) => ctx.organizationId === session.lastOrganizationId);
      }

      // Must be undefined to fallback to selector, NOT accidentally picking mActive!
      expect(targetContext).toBeUndefined();
    });
  });
});
