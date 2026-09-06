/**
 * Test routes — E2E session registration (development mode only).
 * Registra sesiones de prueba en VT_SESSION_CONFIG para uso sin OAuth.
 */

import { Router, Request, Response } from "express";
import { VT_SESSION_CONFIG } from "../request-context/request-context.middleware";

export function createTestRoutes(): Router {
  const router = Router();

  // POST /api/v1/test/session/register
  // Registra una sesión de prueba en memoria (dev mode only)
  router.post("/test/session/register", (req: Request, res: Response) => {
    if (process.env.NODE_ENV !== "development") {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const {
      vt_sid,
      identityId,
      displayName,
      membershipId,
      organizationId,
      role,
    } = req.body;

    if (!vt_sid || !identityId) {
      res.status(400).json({ error: "Missing vt_sid or identityId" });
      return;
    }

    VT_SESSION_CONFIG.set(vt_sid, {
      identityId,
      displayName,
      membershipId,
      organizationId,
      role,
    });

    res.json({ success: true });
  });

  return router;
}
