/**
 * AdminModule — Ciclo 2
 * Exporta AdminController y servicios para registro en AppModule.
 * Dependencia: @vt/auth (SessionService, withTx, withTenantContext)
 */

import { Module } from "@nestjs/common";
import { AdminController } from "./admin.controller";

@Module({
  controllers: [AdminController],
  providers: [],
  exports: [],
})
export class AdminModule {}
