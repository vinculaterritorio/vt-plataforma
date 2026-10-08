# Encargo para Codex — CONTRA en sólo lectura de #346 (08-10-2026)

Tu entrega de #314 grupo 1 está revisada y medida en verde por la sesión
principal (27 de 27 tuyas; 1540 de 1540 de la web al integrar). No está en
`origin/main` todavía: el empuje espera un token de GitHub vigente. No hagas
nada más en esa rama.

Ahora: **revisas, no construyes.** Lees el árbol y dictaminas. No editas
código, no ejecutas `verify`, `gate` ni `e2e`, no cierras nada.

## Qué revisas
La rama **`claude/346`** (5 commits sobre `ae7a364`; la construyó un agente de
la sesión principal). Para leerla, sin cambiar de rama:

```
git log --oneline ae7a364..claude/346
git diff ae7a364...claude/346
```

Qué hace: retira `POST /admin/platform/actions/claim` y `GET /admin/platform`
del API, del contrato y de la web. El primer administrador de la plataforma ya
sólo nace por `platform_admin_pendiente` y la herramienta de aprovisionamiento.

## Criterio contra el que dictaminas
Con `platform_admin` vacía, **ninguna ruta ni pantalla permite obtener la
administración de la plataforma**. Orden del dueño (07-10): «esto jamás debe y
puede ser un ofrecimiento real».

## Lo que quiero que ataques («¿qué haría falso este verde?»)
1. ¿Queda **otro camino** al puesto que no sea el pendiente? Busca cualquier
   `INSERT` en `platform_admin`, en código, herramientas, semillas y pruebas que
   corran contra una base real.
2. `apps/api/src/plataforma-sin-reclamo-http.test.ts`: ¿muerde de verdad? El
   agente dice que reponer la ruta la pone en rojo, y que renombrarla también
   (recorre el router). ¿Hay una forma de reponer el reclamo que no la dispare?
3. Hallazgo abierto **H-346-01**: `db/migrations/0009_platform_admin.sql`
   concede `INSERT` y `DELETE` sobre `platform_admin` a `vt_app_runtime`, y la
   tabla no tiene RLS. Hoy la garantía es «un solo sitio del código inserta»; la
   base no lo impone. Dime si es explotable desde alguna ruta existente y qué
   mínimo lo cerraría. No escribas la migración.
4. Los e2e que antes reclamaban ahora siembran con `sentarEnPlataforma`
   (`apps/web/e2e/oraculo.ts`). ¿Esa siembra se parece al camino real, o deja de
   medirse algo que antes se medía?
5. Orden de despliegue: el agente propone **web antes que API**, al revés de lo
   habitual. ¿Es correcto? ¿Qué ve una persona con la web vieja y el API nuevo?
6. Que no se haya debilitado ninguna prueba para que pase: mira los cambios en
   `platform-admin.test.ts`, `platform-admin-pendiente.test.ts`,
   `platform-admin-quien-otorgo.test.ts`, `politicas-cableadas.test.ts` y
   `openapi-contract-smoke.test.ts`.

## Qué entregas
Un fichero, y sólo ese, en tu rama `codex/314-incidentes`:
`gobernanza/evidencia/issue-346/CONTRA_CODEX_2026-10-08.md`, con veredicto
(APPROVE, APPROVE_WITH_FINDINGS o REJECT) y una tabla: hallazgo → fichero y
línea → por qué → arreglo mínimo. Lo que no hayas podido comprobar leyendo va
como NO MEDIDO.

## No puedes tocar
Nada más que ese fichero. No abras issues ni dejes un comentario como cierre.
