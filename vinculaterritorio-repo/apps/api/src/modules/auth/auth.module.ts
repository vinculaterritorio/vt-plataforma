/**
 * AuthModule — proporciona servicios de OAuth + sesión (T-01).
 * SessionService es ÚNICO (el de @vt/auth) y se exporta para que
 * RequestContextMiddleware (aplicado en AppModule) reciba LA MISMA instancia
 * en la que el login escribe la sesión.
 */

import { Module } from "@nestjs/common";
import { OAuthService, SessionService } from "@vt/auth";
import { AuthController } from "./auth.controller";
import { resolveOidcConfig } from "./oidc.config";

@Module({
  controllers: [AuthController],
  providers: [
    SessionService,
    {
      provide: OAuthService,
      useFactory: () => {
        const cfg = resolveOidcConfig();
        return new OAuthService(cfg.domain, cfg.clientId, cfg.clientSecret, cfg.redirectUri);
      },
    },
  ],
  exports: [SessionService, OAuthService],
})
export class AuthModule {}
