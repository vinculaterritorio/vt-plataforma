# Humo autenticado: guardar la cookie fuera del repositorio y correrlo (#67)

No pegues la cookie en el chat, en el LEDGER ni en un commit. El guion
(`scripts/smoke-prod-burp-set.mjs`) la lee de un fichero **fuera del
repositorio** y se niega si el fichero está dentro. Nunca la imprime.

## Producción — lo hace el dueño, con la cuenta de prueba (decisión D-3, 06-10-2026)

1. Entra en <https://plataforma.vinculaterritorio.cl> con la **cuenta de prueba
   dedicada**, no con una cuenta personal. (`www.vinculaterritorio.cl` es sólo
   la portada de marketing: ahí no hay sesión.)
2. DevTools → Application → Cookies → `vt_sid` → copia el valor.
3. Guárdalo con el Bloc de notas en `F:\Code\VT-backups\vt_sid.txt` (sólo el
   valor; el guion tolera el salto de línea final y el prefijo `vt_sid=`).
4. Corre el humo:

```powershell
$env:VT_SID_FILE = 'F:\Code\VT-backups\vt_sid.txt'
$env:SMOKE_MODE = 'tras_redeploy'
node F:\Code\VT\scripts\smoke-prod-burp-set.mjs
```

5. Borra el fichero al terminar y cierra la sesión de la cuenta de prueba.

**Cómo se lee la salida.** Una línea por ruta (`OK` o `FAIL`, estado y código de
error) y un resumen: `origen=… columna=… filas=28 fallos=0 · 22×200 6×403`.
Sale con 0 si no hay fallos, 1 si los hay y 2 si no pudo medir (sin cookie,
fichero dentro del repo u origen que no responde). Falla siempre, lo espere el
set o no, ante un «Cannot <VERBO>» o una respuesta HTML: son la firma de una
ruta que el API no tiene o de un proxy que no lo resuelve. Un `401` en todas las
filas significa que la cookie caducó, no que el producto falle.

Lo que se anota como evidencia: el resumen y las líneas `FAIL`, con el SHA que
`pnpm vigilar` dice que corre el API. La cookie, nunca.

## Local — para probar el guion sin tocar producción

Contra el stack de Docker (`localhost:3000`, base `vt`), con una sesión acuñada
de una persona del seed. Desde `apps/api`, con `DATABASE_URL` y
`DATABASE_MIGRATION_URL` apuntando a `vt` (el `.env` apunta a `vt_dev`):

```bash
pnpm -s exec tsx src/tools/acunar-sesion.cli.ts <identityId> <organizationId> <rol> > F:/Code/VT-backups/vt_sid_local.txt
SMOKE_BASE=http://localhost:3000 VT_SID_FILE=F:/Code/VT-backups/vt_sid_local.txt node scripts/smoke-prod-burp-set.mjs
```

Fuera de producción el guion compara por defecto la columna
`esperado_tras_redeploy`, que es la del código de `main`.

`F:\Code\VT-backups\` está fuera del monorepo a propósito.

## Local por rol — los cinco perfiles de #348

`SMOKE_SESIONES` es un directorio fuera del repo con un fichero por clave de
`roles_exigidos`. Antes de sondear, el guion pide `GET /api/v1/session` con
cada uno y lo compara con `sesiones` del set (rol, tipo de organización,
`platformAdmin`): una cookie guardada con el nombre de otro rol sale NO MEDIDO
(2), no mide a otro. Qué hace falta para cada clave:

| Clave | Sesión |
|---|---|
| `gestor_institucional_universidad` | María (…031) en la UnACh (…001), `gestor_institucional` |
| `representante_empresarial` | Rodrigo (…032) en Agrícola Las Vegas (…004) |
| `gestor_regional_secretaria` | María (…031) en la Secretaría Técnica (…002), `gestor_regional` |
| `gestor_regional_gore` | organismo `estado` con `gestor_regional` y relación de observación **vigente**, otorgada por HTTP (`POST /admin/organizations/:id/regional-observation`). El corpus no lo trae: fixture con marca, como `apps/api/src/pruebas/gobierno-regional.ts` |
| `administracion_plataforma` | identidad en `platform_admin` **con contexto** en una organización propia: las políticas de dominio exigen contexto, y sin él trece filas dan 403 `VT_CONTEXT_INVALID` |

El límite es de 300 peticiones por minuto y por identidad, y María va en dos
claves: entre dos corridas seguidas, espera un minuto o saldrán `429`, que el
guion marca como límite, no como fallo del producto. Corrida medida:
`gobernanza/evidencia/issue-348/CORRIDA_LOCAL_2026-10-20.md`.
