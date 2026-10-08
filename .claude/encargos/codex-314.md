# Encargo para Codex — issue #314, grupo 1 (08-10-2026)

Trabajas en `F:/Code/VT-codex`, rama **`codex/314-incidentes`**. Una sola
issue, y de ella sólo el grupo 1. Quien integra es la sesión principal, con
`scripts/integrar-rama.sh`.

## De dónde partes
Tu rama va 30 commits por detrás de `origin/main` (`ae7a364`) y tiene trabajo
sin confirmar: `IncidentsPanel.tsx`, su CSS y su prueba, y
`services/security.ts` con su prueba. Primero confírmalo tal como está, después
trae `origin/main` a tu rama y resuelve lo que choque. No lo descartes.

## Qué falta
Decisión interina del dueño (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`,
«#314»): las 24 operaciones del API sin pantalla reciben pantalla, por grupos, y
ninguna se retira del contrato. **Grupo 1: incidentes de seguridad —registrar,
decidir la notificación, cambiar el estado—, por la Ley 21.719.**

## Criterio de aceptación
- Las tres operaciones se pueden hacer desde la pantalla, consumiendo las rutas
  que ya existen en el API. No se añaden ni se cambian rutas.
- La pantalla enuncia en texto **quién puede ver** lo que se guarda (guardar no
  es publicar).
- Los errores dicen qué pasó y qué hacer; sin identificadores internos.
- Nada de datos personales en lo que se muestra de más ni en lo que se registra.
- Componente con sus estados (reposo, foco visible, deshabilitado, cargando,
  error), operable por teclado, axe sin violaciones, cero literales de color y
  cero `--vt-p-*`.
- Pruebas del panel y del servicio en verde. Lo que no midas en navegador va
  como **NO MEDIDO** en tu nota de entrega.

No pude leer el cuerpo de la issue (el token de GitHub del proyecto responde
401). Si tú sí puedes y sus criterios dicen otra cosa, mandan los suyos: anota
la diferencia en el mensaje de tu último commit.

## No puedes tocar
`definicion/`; `.env`; `db/migrations/`; `CLAUDE.md`; `gobernanza/LEDGER.md`;
`gobernanza/SESSION_STATE.json`; `.claude/orquestacion.json`; `apps/api/`;
`packages/contracts/`. Si crees que hace falta tocar el API o el contrato, te
detienes y lo dices: no lo haces.

Tampoco toques, porque la sesión principal trabaja ahí (#346):
`apps/web/src/app/(protected)/mi-trabajo/`, `apps/web/src/services/platform.ts`
y `apps/web/e2e/`.

## Tampoco
- No lances `pnpm verify`, `pnpm gate` ni `pnpm e2e`: una sola suite pesada a la
  vez en la máquina, y la corre la sesión principal. Pruebas de los ficheros que
  toques, sí.
- No empujas `main`, no migras producción y no despliegas.
- No abras issues ni dejes un comentario como cierre.
