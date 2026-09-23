# S-011 — Aprendizaje operativo verificable

Origen: solicitud explícita del dueño del 23-09-2026 tras auditoría del loop;
VT-REQ-GOV-003 (conservar identificadores), VT-REQ-GOV-007 (verificación mecánica),
VT-REQ-BLD-001 (trazabilidad). Extiende herramientas de ingeniería, no la memoria
multi-tenant del producto descrita en ADR-054. WIP=1.

## Criterios de aceptación

1. Un clon sin perfil privado descubre contrato, índice, recuperación y cierre.
2. Lecciones, recuperación, ejecuciones y experimentos tienen contrato validado.
3. La recuperación precede al plan y cada lección recuperada se aplica o descarta
   con motivo. La ejecución captura comando, resultado, tiempo y huellas.
4. VERIFIED_DONE requiere criterios, implementación y evidencia ejecutada; referencias
   inexistentes y afirmaciones GitHub falsas fallan sin modificar GitHub.
5. El ledger conserva su prefijo histórico. Rectificaciones agregan CORRECTS o
   SUPERSEDES; no sustituyen entradas anteriores.
6. Un defecto responsive restaurado en memoria hace fallar el observable en
   navegador; pasar pruebas de clases/botones no certifica un viewport.
7. Dos tareas separadas demuestran persistencia, descubrimiento y una decisión
   cambiada por la lección; los negativos detectan piezas ausentes.
8. Experimentos comparan métrica y condiciones explícitas; repetir DISCARD/CRASH
   requiere evidencia o hipótesis nueva; supersedes es acíclico y coherente.
9. La puerta local normal ejecuta el control. No se afirma protección remota
   obligatoria ni resistencia frente a manipulación deliberada de todo el repositorio.

## Plan mínimo y límites

P0: contrato portable → schema → recibos → validador/cierre → ledger → referencias
Git/GitHub → responsive. P1: experimentos → anti-repetición → sustituciones →
reutilización entre tareas y arranque limpio. Pruebas con node:test y herramientas
ya disponibles. Sin dependencias nuevas, servicios ni almacenamiento externo.

Producción, credenciales, gastos, publicación e infraestructura externa quedan
fuera del alcance. Autonomía para edición y pruebas locales reversibles. Los
checkpoints deben referir tarea, alcance y acción. No modificar P-* ni definicion/.

## CURRENT_BASELINE (inspección actual, no resultado histórico reejecutado)

- HEAD inicial: 1b75e0bc289c75eb28dab0993872d3b57b2908c7.
- Contratos: AGENTS.md, CLAUDE.md, gobernanza/PROMPT_CONCILIO.md y estado/ledger.
- Validadores: scripts/check-*.mjs; verify.sh, verificacion-autoritativa.sh;
  pruebas node:test en scripts/pruebas/; hook pre-push opcional.
- Memoria local previa: perfil Claude fuera del repositorio; no es dependencia
  válida de un clon nuevo.
- Al iniciar había README.md y SCHEMA.md sin versionar en docs/agent-memory/.
  Durante la inspección otro proceso añadió INDEX, dos lecciones, un recibo y
  check-agent-learning.mjs. Se solicitó coordinación antes de modificar esas rutas.
- Esos borradores atribuyen TopBar a #199 (que es un CHECK de roles SQL), afirman
  mutación no acreditada y tienen formatos incompatibles. No son evidencia L4.
- L-140 sigue truncada; L-141 cita L-035 como SideNav, aunque trata CODE-03/API.
- GitHub consultado: #202 CLOSED afirma #207 merged, pero #207 OPEN sin mergedAt;
  #200 recomienda abandonar triggers y #206 sí fue mezclado con triggers.
- Responsive: tests de TopBar cuentan botones; los de SideNav comprueban clases.
  Ninguno acredita por sí solo visibilidad por viewport.
- Node v24.19.0 y pnpm 9.12.0 disponibles. Los resultados del gate completo y
  navegador se registrarán como ejecuciones actuales, sin heredar números históricos.

## Concilio

SPEC/CODE/REVIEW/CONTRA: orquestador. Especialistas: backend, bi, frontend con
checklist ui-ux. Contra inicial: recibos autodeclarados también pueden mentir;
se requiere captura por herramienta y pruebas negativas, sin prometer firma criptográfica.
