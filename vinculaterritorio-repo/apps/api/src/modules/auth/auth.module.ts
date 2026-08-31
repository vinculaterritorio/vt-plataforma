/**
 * AuthModule — proporciona servicios de OAuth + sesión
 * Exports para inyección: OAuthService, SessionService
 */

import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { OAuthService, SessionService } from "@vt/auth";

@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: OAuthService,
      useFactory: () => {
        return new OAuthService(
          process.env.AUTH0_DOMAIN || "http://localhost:9090",
          process.env.AUTH0_CLIENT_ID || "mock-client-id",
          process.env.AUTH0_CLIENT_SECRET || "mock-client-secret",
          process.env.OIDC_REDIRECT_URI || "http://localhost:3000/api/v1/auth/callback"
        );
      },
    },
    {
      provide: SessionService,
      useFactory: () => {
        return new SessionService();
      },
    },
  ],
  exports: [OAuthService, SessionService],
})
export class AuthModule {}
