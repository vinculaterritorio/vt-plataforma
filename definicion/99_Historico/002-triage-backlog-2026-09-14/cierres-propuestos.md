# Cierres propuestos

**Ninguno ejecutado.** Este documento es texto listo para pegar, nada más. El
cierre lo decide el dueño.

Sólo hay **dos**, y las dos llevan la misma reserva escrita en su propio cuerpo,
porque sin ella el cierre sería falso: la evidencia es local, **GitHub Actions no
ejecuta ningún job** desde el 12-09 (#94) y **no existe prueba autenticada contra
producción** (#67).

---

## #42 — S-009 Aislamiento multi-tenant → `HECHA_EN_CODIGO`

> Verificado el 14-09-2026 sobre `HEAD 4ce266e` contra `vt_postgres`/`vt_dev`. Siete de los ocho controles, medidos:
>
> - `vt_app_runtime` NOLOGIN y NOBYPASSRLS: `SELECT rolname, rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname LIKE 'vt_%'` → `vt_app_runtime | f | f | f`.
> - RLS en FORCE: `count(*) FILTER (WHERE relforcerowsecurity)` = **46 de 46** tablas con RLS activa.
> - DEFAULT DENY sin `vt.organization_id`: `BEGIN READ ONLY; SET LOCAL ROLE vt_app_runtime; SELECT count(*) FROM need` → **0**. Con contexto → **9**.
> - No puede desactivar RLS (ADR-043): `ALTER TABLE need DISABLE ROW LEVEL SECURITY` → `ERROR: must be owner of table need`.
> - No puede eludirla: `SET LOCAL row_security = off; SELECT count(*) FROM need` → `ERROR: query would be affected by row-level security policy for table "need"`. Fallo seguro, no lectura silenciosa.
> - Org A no lee objeto de Org B por ID y el 404 es indistinguible: `pnpm --dir apps/api exec vitest run src/spec-acceptance.test.ts` → **31/31**, bloque «S-009 — Aislamiento multi-tenant transversal».
> - `WITH CHECK` de inserción cruzada y UPDATE/DELETE cruzados: cubiertos por `db/tests/cross-tenant.sql`, que `scripts/verificacion-autoritativa.sh:285-290` ejecuta sobre un clon sin datos de desarrollo.
>
> **Reserva explícita, y es la única razón por la que este cierre no es total:** el criterio dice «pasa **en CI**». Hoy GitHub Actions no arranca ningún job (#94, bloqueo de facturación), así que esto es *hecho en local, sin verificar en CI ni en producción*. Al desbloquear #94, la primera corrida verde es la evidencia que falta. Reabrir si sale roja.
>
> Un control no lo midió el evaluador con sus propias manos: `WITH CHECK` y los UPDATE/DELETE cruzados. Existen en `cross-tenant.sql` y la puerta los ejecuta, pero escriben, y el mandato era no tocar nada. Eso es cita, no medición.

**Si el dueño exige la letra del criterio («pasa en CI»), esto es `PARCIAL`, no
`HECHA`.** Queda dicho para que el cierre sea una decisión y no un descuido.

---

## #35 — S-002 Identidad canónica → `HECHA_EN_CODIGO`, con enmienda

> Verificado el 14-09-2026 sobre `HEAD 4ce266e`. `pnpm --dir apps/api exec vitest run src/spec-acceptance.test.ts` → 31/31, con el caso «S-002/VT-IAM-RF-001 — JIT crea person+vt_identity+authentication_identity; cero merge por email (ADR-045)», que comprueba `authentication_identity` por `(provider, subject)`. `apps/api/src/auth/auth.test.ts:298-358` cubre el resto: un mecanismo conocido resuelve sin vincular nada (`:298`), nunca nace un segundo mecanismo con el mismo `(provider, subject)` (`:352`), y sin aprovisionamiento explícito una cuenta desconocida no crea identidad (`:340`).
>
> **Un criterio de esta issue quedó superado y se cierra enmendado, no cumplido.** El criterio decía: «Dos providers con mismo email → dos identidades + linking pendiente». **ADR-045** decidió otra cosa, y es lo que hace el código: un correo **verificado** vincula a la **misma** identidad (`auth.test.ts:306`); un correo **sin verificar** no vincula y deja una solicitud para revisión humana (`:318`); un correo verificado presente en dos identidades distintas no elige y pide revisión (`:330`). La tabla `identity_link_request` existe en la base. Lo que la issue pedía proteger —cero fusión automática por correo no verificado— se cumple; la forma es la de ADR-045.
>
> Misma reserva que #42: hecho en local, **sin verificar en CI** (#94) ni en producción (#67).

---

## Lo que NO se propone cerrar, y por qué conviene decirlo

- **#20** — bajo orden explícita del dueño de no cerrarse en esta corrida. Su cableado está bien; lo que falta es una corrida real de Actions, que depende de #94.
- **#68** — el código está entero en `main` y la migración 0052 aplicada en producción, pero su criterio de cierre, escrito por el propio dueño, es «cuando esas dos filas existan». Hoy hay **2 admins de 3**, con un correo concedido y nunca consumido. Falta una persona que entre una vez con Google.
- **#26** — un frente de cinco terminado. Cerrarla enterraría el CORS permisivo reproducido contra producción.
- **#3** — sus cinco módulos aparecen ✅, pero dos citan el gate `G-R-4`, que **no existe en el ledger**. Cerrarla hoy sería dar por actada una evidencia que nadie escribió. Dos salidas: escribir el acta que falta, o cerrar citando código en vez de gate — pero eligiendo, no por inercia.
- **Las 18 bloqueadas** — una issue bloqueada no se cierra: se etiqueta y se le pone dueño. Ver `bloqueos-humanos.md`.

## Dos correcciones de cuerpo, que no son cierres

1. **#71**: el título dice «40 de 198». Medido con el trinquete de `contrato-openapi.test.ts`: son **34 declarados / 153 servidos / 120 sin declarar**. Con las cifras viejas nadie sabe si mejora o empeora.
2. **#16**: el paso 2 manda reemplazar el secreto «en Vercel env vars». El intercambio OIDC lo hace la API en **Railway**. Seguir el paso tal como está escrito no rota nada.
