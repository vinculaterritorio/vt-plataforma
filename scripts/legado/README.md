# scripts/legado

Guiones que estaban sueltos en la raíz del repositorio y que nada llama ya.
Se movieron aquí el 09-10-2026 al ordenar la raíz; no se borraron.

| Guion | De cuándo | Qué hacía | Qué se usa hoy |
|---|---|---|---|
| `post-reboot-setup.ps1`, `wait-for-docker.ps1` | 13/14-09-2026 | Esperar a Docker Desktop y levantar el stack tras reiniciar | `docker-setup.ps1` (raíz) y `pnpm preflight` |
| `setup-complete.ps1`, `setup-infra.sh` | 13-09 / 01-10-2026 | Preparación inicial del entorno | `docker-setup.ps1` / `docker-setup.sh` y `docs/operaciones/DEPLOYMENT-LOCAL-GUIA.md` |
| `verify-simple.ps1`, `verify-system.ps1` | 01-10-2026 | Comprobaciones a mano del stack | `pnpm preflight`, `pnpm verify`, `pnpm gate` |
| `VERCEL_FIX_MANUAL.sh`, `VERCEL_POST_DEPLOY.sh` | 13-09-2026 | Arreglos puntuales del primer despliegue en Vercel | `pnpm vigilar` y `scripts/desplegar-api.sh` |

Se escribieron para ejecutarse **desde la raíz del repositorio**. Si alguno se
vuelve a necesitar, se lanza desde allí (`pwsh scripts/legado/<guion>`) y se
revisa antes: no se han vuelto a medir desde su fecha.
