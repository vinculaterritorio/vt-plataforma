"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withTenantContext = withTenantContext;
async function withTenantContext(tx, ctx, fn) {
    await tx.query("SELECT set_config('vt.organization_id', $1, true)", [ctx.organizationId]);
    return fn(tx);
}
//# sourceMappingURL=db-context.js.map