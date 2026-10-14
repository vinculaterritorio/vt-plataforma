const { ref, uuid, str, dt, int, n, d, en, arr, obj } = require("./lib.cjs");
const MM = "membership.manage", PA = "platform.admin";
const ROLES = ["gestor_institucional", "gestor_regional", "representante_empresarial"];
const KINDS = ["universidad", "empresa", "estado", "operador"];
const invitacion = obj(["id", "organizationId", "email", "role", "invitadaPor", "creadaEn"], { id: uuid, organizationId: uuid, email: d(str, "PII: el correo invitado"), role: en(...ROLES), invitadaPor: d(uuid, "vt_identity de quien invitó"), creadaEn: dt });
const sinCtx = "Sesión sin organización (propia o en act-as) — VT_CONTEXT_INVALID: el controlador llama a exigirContexto además de la policy de plataforma (hallazgo H-71-07)";
const fila = obj(["numero", "nombreLegal", "tipo", "cut"], { numero: int, nombreLegal: str, tipo: str, cut: str });
module.exports = {
  titulo: "Administración: membresías (invitaciones, sustituciones), plataforma e incidentes",
  fuente: "controllers/admin-memberships.controller.ts, platform-admin.controller.ts, incidents.controller.ts · modules/organizations/substitution.service.ts, db/membresia-pendiente.repository.ts, modules/organizaciones/ingesta*.ts, modules/admin/admin.service.ts, modules/audit/incident.service.ts",
  tag: "admin",
  ops: [
    { m: "post", p: "/admin/memberships/{id}/actions/replace", op: "replaceMembership", pol: MM, sum: "Sustituir a quien ocupa un puesto (VT-M01-RF-009): el sucesor hereda rol y permisos; el puesto nunca queda vacío",
      body: obj(["successorIdentityId", "reason"], { successorIdentityId: d(uuid, "vt_identity de quien sucede"), reason: d(str, "No vacío; queda en el registro") }),
      ok: { d: "Sustitución registrada", schema: ref("MembershipSubstitution") },
      e: { 400: "Sin motivo o sin sucesor — VT_VALIDATION_FAILED", 404: "Membresía de otra organización o inexistente, o sucesor inexistente — VT_NOT_FOUND", 409: "La membresía no está activa, el sucesor es la misma persona, o hay permisos sobre objetos concretos sin revisar — VT_CONFLICT", 500: "id o successorIdentityId que no son uuid: se consultan sin comprobar la forma — VT_INTERNAL_ERROR (hallazgo H-71-09, por lectura; no medido)" } },
    { m: "get", p: "/admin/memberships/substitutions", op: "listMembershipSubstitutions", pol: MM, sum: "Historial de sustituciones de la organización con su motivo",
      ok: { d: "Sustituciones", schema: arr(obj(["id", "role", "reason", "performedAt", "outgoingMembershipId", "successorMembershipId", "performedBy"], {
        id: uuid, role: en(...ROLES), reason: str, performedAt: dt, outgoingMembershipId: uuid, successorMembershipId: uuid, performedBy: d(uuid, "vt_identity"),
      })) } },
    { m: "post", p: "/admin/memberships/invitations", op: "createMembershipInvitation", pol: MM, sum: "Invitar por correo a la organización del contexto con un rol (VT-M01-RF-007)",
      desc: "La membresía se concede cuando esa persona entre con un correo VERIFICADO igual al invitado. Nadie se invita a sí mismo.",
      body: obj(["email", "role"], { email: { type: "string", maxLength: 254, pattern: "^[^@\\s]+@[^@\\s]+$", description: "Se recorta y pasa a minúsculas" }, role: en(...ROLES) }),
      ok: { s: 201, d: "Invitación pendiente; audita MembershipInvited", schema: invitacion },
      e: { 400: "Rol fuera del catálogo o correo sin forma — VT_VALIDATION_FAILED", 403: "No se pudo resolver la identidad de quien invita — código VT_FORBIDDEN, que NO está en el enum de Error (hallazgo H-71-03)", 409: "Invitarse a sí mismo, o ya hay una pendiente para ese correo y rol — VT_CONFLICT" } },
    { m: "get", p: "/admin/memberships/invitations", op: "listMembershipInvitations", pol: MM, sum: "Invitaciones pendientes de la organización",
      ok: { d: "Pendientes", schema: arr(invitacion) } },
    { m: "delete", p: "/admin/memberships/invitations/{id}", op: "withdrawMembershipInvitation", pol: MM, sum: "Retirar una invitación pendiente; audita MembershipInvitationWithdrawn",
      ok: { d: "Retirada (200 con cuerpo)", schema: obj(["retirada"], { retirada: { type: "boolean", enum: [true] } }) },
      e: { 404: "No existe, es de otra organización o ya se usó — VT_NOT_FOUND" } },
    { m: "get", p: "/admin/metrics", op: "getPlatformMetrics", pol: PA, sum: "Conteos globales para el panel de plataforma",
      desc: "Se calcula con withTx, SIN contexto de tenant, sobre tablas con RLS FORCE (need, challenge, membership): lo que el rol de la aplicación no ve sin tenant no se cuenta (hallazgo H-71-08). Sin prueba propia según el controlador.",
      ok: { d: "Conteos", schema: obj(["totalNeeds", "totalChallenges", "totalUsers", "totalOrganizations"], { totalNeeds: int, totalChallenges: int, totalUsers: int, totalOrganizations: int }) } },
    { m: "get", p: "/admin/organizations/audit", op: "listOrganizationsAudit", pol: PA, sum: "Organizaciones con miembros activos y necesidades — PRIMERA página de 100, fija",
      desc: "Envelope {data, meta}: la única forma de paginar distinta de X-Total-Count, y sin parámetros para pedir la página 2. Mismo aviso de RLS que /admin/metrics para totalNeeds y totalMembers (H-71-08).",
      ok: { d: "Página 1 de 100", schema: obj(["data", "meta"], {
        data: arr(obj(["organizationId", "organizationName", "kind", "totalMembers", "totalNeeds"], { organizationId: uuid, organizationName: str, kind: en(...KINDS), totalMembers: int, totalNeeds: int })),
        meta: ref("PageMeta"),
      }) } },
    { m: "get", p: "/admin/memberships/audit", op: "listMembershipsAudit", pol: PA, sum: "Membresías de todas las organizaciones — PRIMERA página de 100, fija",
      desc: "Envelope {data, meta} sin parámetros de página. Mismo aviso de RLS (H-71-08).",
      ok: { d: "Página 1 de 100, más recientes primero. fullName es PII", schema: obj(["data", "meta"], {
        data: arr(obj(["membershipId", "vtIdentityId", "organizationId", "organizationName", "fullName", "role", "status", "validFrom"], {
          membershipId: uuid, vtIdentityId: uuid, organizationId: uuid, organizationName: str, fullName: str, role: en(...ROLES), status: en("active", "suspended", "revoked"), validFrom: dt, validUntil: n(dt),
        })),
        meta: ref("PageMeta"),
      }) } },
    { m: "patch", p: "/admin/organizations/{id}", op: "updateOrganizationAsAdmin", pol: PA, sum: "Editar la ficha de cualquier organización (platform.admin)",
      desc: "Campo ausente = se conserva; null o vacío = se borra (salvo legalName y kind, que no se vacían).",
      body: obj([], { legalName: { type: "string", minLength: 2, maxLength: 200 }, kind: en(...KINDS), abbreviation: n({ type: "string", maxLength: 32 }), region: n({ type: "string", maxLength: 120, description: "Texto libre heredado; la comuna la edita la propia organización" }), email: n({ type: "string", maxLength: 254, pattern: "^[^@\\s]+@[^@\\s]+$" }), website: n({ type: "string", maxLength: 400 }), description: n({ type: "string", maxLength: 2000 }) }),
      ok: { d: "Resumen; audita OrganizationUpdated", schema: obj(["organizationId", "organizationName", "kind"], { organizationId: uuid, organizationName: str, kind: en(...KINDS) }) },
      e: { 400: "Nombre fuera de 2..200, tipo fuera del catálogo, largo excedido o correo sin forma — VT_VALIDATION_FAILED", 404: "No está en el directorio o el id no es uuid — VT_NOT_FOUND" } },
    { m: "post", p: "/admin/organizations/import", op: "importOrganizations", pol: PA, sum: "Alta masiva desde CSV. Por defecto es un ENSAYO; sólo escribe con ?aplicar=1",
      desc: "Responde 200 con el informe tanto en ensayo como aplicando. Si alguna fila se rechaza no se escribe ninguna (aplicado: false). Cabeceras reconocidas: nombre_legal, tipo y, opcional, cut (con alias). Máximo 400 filas.",
      q: [{ name: "aplicar", schema: en("1", "true"), desc: "Cualquier otro valor, o ausente, es un ensayo" }],
      body: obj(["csv"], { csv: d(str, "El listado como texto; se detecta el separador (coma o punto y coma) y la marca de orden de bytes") }),
      ok: { d: "Informe fila a fila; audita OrganizationCreated por cada organización creada", schema: obj(["separador", "problemas", "leidas", "nuevas", "yaExistian", "rechazadas", "sinTerritorio", "aplicado", "veredictos"], {
        separador: str, problemas: d(arr(str), "Problemas del archivo entero; si hay alguno no se evalúa ninguna fila"), leidas: int, nuevas: int, yaExistian: int, rechazadas: int, sinTerritorio: int, aplicado: { type: "boolean" },
        veredictos: arr(obj(["estado", "fila"], {
          estado: en("nueva", "ya-existe", "rechazada"), fila, organizationId: d(uuid, "En 'nueva' sólo si se aplicó; en 'ya-existe', la existente"), cutResuelto: n(str), motivo: d(str, "Sólo en 'rechazada'"),
        })),
      }) },
      e: { 400: "Falta el campo csv como texto — VT_VALIDATION_FAILED" } },
    { m: "post", p: "/admin/incidents", op: "createSecurityIncident", pol: PA, sum: "Registrar un incidente de seguridad (VT-SEC-IR-001)",
      body: obj(["severity", "title", "scope", "impact", "actions"], {
        detectedAt: d(dt, "Por defecto, ahora. No puede ser futura"), severity: en("baja", "media", "alta", "critica"),
        title: { type: "string", minLength: 8 }, scope: { type: "string", minLength: 8 }, impact: { type: "string", minLength: 8 }, actions: { type: "string", minLength: 8 },
        affectedOrganizations: arr(uuid),
      }),
      ok: { s: 201, d: "Incidente en 'abierto'", schema: ref("SecurityIncident") },
      e: { 400: "Severidad fuera del catálogo, texto < 8, fecha ilegible o futura — VT_VALIDATION_FAILED", 403: sinCtx } },
    { m: "get", p: "/admin/incidents", op: "listSecurityIncidents", pol: PA, sum: "Incidentes de seguridad de la plataforma",
      ok: { d: "Incidentes", schema: arr(ref("SecurityIncident")) }, e: { 403: sinCtx } },
    { m: "post", p: "/admin/incidents/{id}/actions/decide-notification", op: "decideIncidentNotification", pol: PA, sum: "Decidir la notificación regulatoria (Ley 21.719). Aparte de set-status: cerrar no decide notificar",
      body: obj(["decision"], { decision: en("pendiente", "no_corresponde", "notificada"), reason: d(str, "Obligatorio (>= 20) si no_corresponde"), notifiedAgencyAt: d(dt, "Obligatorio si notificada") }),
      ok: { d: "Incidente con la decisión", schema: ref("SecurityIncident") },
      e: { 400: "Decisión fuera del catálogo, motivo < 20 en no_corresponde, o sin fecha en notificada — VT_VALIDATION_FAILED", 403: sinCtx, 404: "Incidente inexistente — VT_NOT_FOUND", 409: "La transición la rechaza el motor — VT_CONFLICT", 500: "id que no es uuid (22P02 sin traducir) — VT_INTERNAL_ERROR (hallazgo H-71-09; medido en set-status)" } },
    { m: "post", p: "/admin/incidents/{id}/actions/set-status", op: "setIncidentStatus", pol: PA, sum: "Cambiar el estado: abierto, contenido, cerrado (cerrar exige nota)",
      body: obj(["status"], { status: en("abierto", "contenido", "cerrado"), closureNote: d(str, "Obligatoria (>= 20) al cerrar") }),
      ok: { d: "Incidente", schema: ref("SecurityIncident") },
      e: { 400: "Estado fuera del catálogo, nota de cierre < 20, o cerrar sin haber decidido la notificación (decide-notification) — VT_VALIDATION_FAILED", 403: sinCtx, 404: "Incidente inexistente — VT_NOT_FOUND", 409: "La transición la rechaza el motor — VT_CONFLICT", 500: "id que no es uuid (22P02 sin traducir) — VT_INTERNAL_ERROR (hallazgo H-71-09; medido en set-status)" } },
  ],
  schemas: {
    PageMeta: obj(["total", "page", "limit"], { total: int, page: { type: "integer", enum: [1] }, limit: { type: "integer", enum: [100] } }),
    MembershipSubstitution: obj(["substitutionId", "role", "reason", "performedAt", "outgoingMembershipId", "successorMembershipId", "grantsTransferred"], {
      substitutionId: uuid, role: en(...ROLES), reason: str, performedAt: dt, outgoingMembershipId: uuid, successorMembershipId: uuid, grantsTransferred: { type: "integer", minimum: 0 },
    }),
    SecurityIncident: obj(["id", "detectedAt", "severity", "title", "scope", "impact", "actions", "affectedOrganizations", "status", "notificationDecision", "createdAt"], {
      id: uuid, detectedAt: dt, severity: en("baja", "media", "alta", "critica"), title: str, scope: str, impact: str, actions: str,
      affectedOrganizations: arr(uuid), status: en("abierto", "contenido", "cerrado"), closedAt: n(dt), closureNote: n(str),
      notificationDecision: en("pendiente", "no_corresponde", "notificada"), notifiedAgencyAt: n(dt), notifiedSubjectsAt: n(dt),
      notifyBefore: n(d(dt, "Plazo legal para notificar")), decisionReason: n(str), createdAt: dt,
    }),
  },
};
