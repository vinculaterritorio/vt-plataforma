/**
 * AuthModule — proporciona servicios de OAuth + sesión
 * Exports para inyección: OAuthService, SessionService
 */

import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";

@Module({
  controllers: [AuthController],
})
export class AuthModule {}
