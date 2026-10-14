# Concilio de entrega #364 — 14-10-2026

## SPEC
Corrección del módulo M07 existente, VT-M07-RF-005, ADR-026 (RequestContext).
Criterios del issue #364: reproducción HTTP previa; persona derivada de sesión;
rechazo del campo del cliente; aislamiento por ambos lados sin oráculo de person;
contrato actualizado y trinquete completo. No decide #314 grupo 2.

## CODE
Construcción original: 6196c214, 4ad18ca9, 24fca600, d4ffadec, ddef62e6.
Codex resolvió el rojo ajeno al cambio funcional en d975679c: el corte de
la prueba de auditoría usa clock_timestamp() de PostgreSQL, como occurred_at.
El evento existía y quedó fuera de la comparación con el reloj del host.
Prueba dirigida de formación repetida por Codex: 21/21, salida 0.

## Especialistas y REVIEW
Backend: identidad, membresía y organización del contexto coinciden con persona
habilitada y membresía vigente. Sin bypass observado. Campo del cliente se
rechaza antes de consultar personas. Cliente y OpenAPI alineados.
Frontend: apply() no tiene consumidores de producto; el cuerpo y motivación
opcionales son coherentes. Sin cambios de pantallas o estilos; checklist ui-ux
sin superficie nueva. No se atribuye verificación visual ni navegador.
BI: conserva autoría/organización/persona desde sesión; sin cambios en KPI,
agregados, small-N ni atribuciones históricas.
QA: la evidencia anterior falla 5/5; con el arreglo pasan 29/29; las dos
mutaciones provocan 5 fallos cada una. Es evidencia del constructor; la puerta
completa del supervisor acredita el candidato actual.

## CONTRA textual y resolución
QA: «La evidencia archivada corresponde a d4ffadec; repetir sobre candidato
integrado, no atribuir verde automáticamente al SHA nuevo». Resolución:
puerta completa sobre d975679c y mediciones de integración; registrar cada SHA.
BI: «Autenticar a quien registra no acredita consentimiento de negocio aprobado
ni condición de estudiante». Resolución: el cierre sólo acredita evitar la
suplantación técnica. #314 grupo 2 permanece abierto; no se decide ese producto.
QA: «Persona desactivada y membresías futuras/vencidas no tienen reproducción
HTTP explícita». Resolución: protección inspeccionada en SQL y pruebas unitarias;
no es un bypass demostrado del arreglo ni criterio nuevo para cerrar #364.
QA del reloj: «Mantiene intactos el filtro y los 11 eventos exigidos». No se
amplió la ventana temporal ni se quitó una expectativa para conseguir verde.

## Evidencia y límites
Revisiones permanentes: issue #364, comentario 6173348633; diagnóstico de reloj,
comentario 6173671146. Conexiones de prueba desde el único .env raíz, redirigidas
por proceso a bases desechables propias. La corrida con dependencias enlazadas
falló en preparación de aplicaciones/Next.js y no acredita puerta verde; se
retiraron los enlaces y se instalaron dependencias locales del lockfile.
Puerta completa sobre d975679c612147f2843c615136ea673d5b67dad9: Todo pasa. API 2774 verdes y 1 omitida (173 archivos); web 2302; UI 524; landing 14; 33 suites SQL; 81 migraciones; scripts 599 verdes, 6 omitidas; tipos, lint, contrato y build de Next.js verdes. Incremental sobre e5e1f74ae3cd82767b92b176923e1740ac10dc07: cinco archivos, 74 verdes. Mutación retirando únicamente la guarda de cuerpos array: 1 roja, recibió 201 en lugar de 400; guarda restaurada, 7/7 verdes. Esto resuelve la objeción de QA sobre un verde producido por el parser. No se atribuye puerta completa al SHA incremental. pnpm verify y e2e NO MEDIDOS. Durante la verificación Claude publicó 3be830f0 y cerró #364; esta entrega añade la corrección del reloj y la evidencia independiente.
Sin despliegue del API ni migraciones de producción en este encargo.
