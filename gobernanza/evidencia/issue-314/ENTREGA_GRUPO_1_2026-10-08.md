# Entrega #314 · grupo 1 · incidentes de seguridad

Rama: `codex/314-incidentes`, árbol `F:/Code/VT-codex`.
Código medido: `4a87b3117e0cd0bd2068b99e074dcba2b46ac2ea`.
Trabajo previo conservado en `12d694c`; `origin/main` incorporado sin conflictos
en `9987204`. Integración a cargo de la sesión principal.

`ENCARGO.md` es el alcance: una issue, sólo grupo 1. La consulta mediante
`F:/Code/VT/scripts/gh-vt.ps1 issue view 314` devolvió `Bad credentials
(HTTP 401)`: cuerpo de la issue NO MEDIDO, ninguna diferencia acreditada.
Repositorio contrastado: `vinculaterritorio/vt-plataforma`.

La pantalla `/admin/seguridad` permite registrar, decidir la notificación y
cambiar el estado mediante las tres rutas existentes. No se cambió API ni
contrato. El fallo de postura no impide gestionar incidentes; una consulta de
registros fallida sigue siendo desconocida después de guardar, sin afirmar una
lista completa. Sin límite silencioso de diez registros.

Visibilidad de administración de plataforma explícita, guardar no publica,
decidir no envía avisos externos, cierre con decisión resuelta, nota y
confirmación. Errores sin mensajes internos, con instrucciones específicas
ante sesión, permiso, conflicto o conexión. No se muestran reportantes ni UUID
como texto ni se agregan logs del contenido.

## Evidencia ejecutada

- `pnpm --dir apps/web test src/components/IncidentsPanel.test.tsx
  src/services/security.test.ts src/app/(protected)/admin/seguridad/page.test.tsx`:
  exit 0, 27/27 (panel 19, servicio 5, integración 3), sin advertencias React en
  última ejecución. Axe del panel en jsdom: cero violaciones.
- `pnpm --dir apps/web exec tsc --noEmit`: exit 0.
- `node specs/001-vs01-ui/design/tokens/check-contrast.mjs`: exit 0,
  pares críticos WCAG AA en ambos temas. Esto mide el sistema de tokens,
  no el resultado visual del panel en navegador.
- Tokens CSS comparados con declaraciones de producción: ninguno inexistente;
  cero colores literales y cero `--vt-p-*`. Tipografía usa `font-size`.
- `git diff --check`: exit 0.

Pruebas del servicio cubren respuesta, rechazo y codificación del identificador.
Panel cubre notificación con fecha ISO, contenido con rerender, campos mínimos,
cierre pendiente, nota y confirmación, errores/foco, preservación y doble envío.
Integración cubre acciones accesibles, postura caída, lista desconocida y
ausencia de administración. Datos de casos exclusivamente en pruebas.

## Concilio y límites

SPEC: VT-SEC-IR-001 → S-008 → rutas existentes, decisión interina #314 del
07-10. CODE: evidencia anterior ejecutada por supervisor. REVIEW: controles
del servidor conservan autoridad; no se cierra gate de producto sin medición
visual completa. Revisiones backend, BI, frontend, UI/UX y QA convocadas.

CONTRA textual: «Pruebas del componente aislado pueden pasar mientras ninguna
de sus tres acciones resulta accesible en la pantalla real». Corregido mediante
integración y pruebas de página. «Una mutación quitar return de los wrappers
conservaría las aserciones post()». Corregido con respuesta y rechazo. Los
tokens inexistentes y shorthand tipográfico inválido detectados por UI/UX se
corrigieron. La objeción backend sobre reintentar ante permiso/sesión/conflicto
se corrigió con mensajes por estado seguro.

CONTRA pendiente: los campos libres pueden contener datos personales escritos
por quien opera. La advertencia no acredita un filtro automático. No hay nuevos
campos personales, identidades de reportantes expuestas ni logs agregados.

Navegador real, teclado, objetivos táctiles, densidades/temas visuales, axe en
navegador, autorización y persistencia de extremo a extremo: **NO MEDIDO**.
El stack compartido sirve el árbol principal, no esta rama; no se levantó ni
alteró un stack adicional para acreditar esta entrega. La medición DOM no
suplanta navegador. No se declara el gate completo ni la issue cerrada.

No se ejecutaron verify/gate/e2e, ni se abrieron issues, ni se publicó comentario
de cierre. Sin push, despliegue, migración ni modificaciones directas a los
archivos prohibidos. Los cambios heredados de main provienen del merge exigido
por el encargo.
