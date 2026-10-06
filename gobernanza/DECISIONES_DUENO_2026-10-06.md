# Decisiones del dueño — 06-10-2026

Lo que el dueño contestó hoy, issue por issue, tal como lo dejó escrito en
GitHub. Cada fila dice qué queda decidido y qué trabajo abre. Asiento: LEDGER
L-184. Las issues de decisión quedaron cerradas por él; **lo que haya que
construir a partir de ellas vive en la issue de seguimiento que cita este
documento**, no en las cerradas.

## Proceso

| Decisión | Qué dijo | Qué cambia |
|---|---|---|
| Regla de cierre | «Este tipo de issues o épicas deben cerrarse, no pueden estar abiertas o iterando tanto sobre el proceso» | Una issue con criterios cumplidos, `## Evidencia` y dictamen favorable se cierra en el acto. Si le queda una decisión, se cierra la parte técnica y se nombra dónde vive el resto |
| #9 · P-11 | No se contrata GitHub Team. Siempre la cuenta `vinculaterritorio`, nunca cuentas personales, con `GITHUB_TOKEN_CLASIC` del `.env` | Sin cambio de plan. La regla de LEARN-049 queda ratificada |
| #10 · P-12 | «No se utilizará workflow, ya que suma gasto adicional. No volver a insistir» | **No hay GitHub Actions.** Se cierra el PR #318 sin mezclar y #238 como no planificada. La verificación sigue siendo local (`pnpm verify`, `pnpm gate`, `pnpm e2e`) |
| #11 · P-20 | Lucide ratificada: «ya se decidió por un diseño único» | Deja de ser provisional |
| Empuje de `main` | Ordenado dos veces el 06-10 | `origin/main` al día. Desplegar el API y migrar producción siguen necesitando su orden |

## Producto y permisos

| Decisión | Qué dijo | Qué abre |
|---|---|---|
| #8 · P-05 | Opción A | La Secretaría Técnica no se subdivide; «compartible con Secretaría Técnica» no entra en VS-01. Sin trabajo |
| #13 · P-26 | GORE Ñuble, CORFO y SERCOTEC son tres organizaciones independientes, no roles; el gobierno regional sólo observa; CORFO y SERCOTEC publican financiación | Diez piezas en #325. Hechas la 1 y la 2 (migración 0084). Siguen abiertas seis preguntas, en #325 |
| #303 · catálogo de agentes | AI-01 es el único implementado; AI-02 a AI-11 siguen deshabilitados hasta que el dueño defina, por agente, rol, historia, criterios y prioridad. El proveedor se decide antes de activar ninguno | Sin trabajo ahora. La propuesta por agente quedó en la issue como referencia |

## Datos y privacidad

| Decisión | Qué dijo | Qué abre |
|---|---|---|
| #281 · P-16 | A: k = 5 también en el directorio filtrado por región; no se devuelve la lista ni `X-Total-Count` cuando el filtro deja menos de 5 | Construcción (API, contrato, pruebas) |
| #282 · P-16 | A: la tabla de administración de plataforma también suprime celdas por debajo de 5 | Construcción (API y pantalla) |
| #283 · P-03 | A: registro duradero de las sugerencias emitidas (tabla o evento `SuggestionEmitted`, sólo ids y contadores) | Construcción con migración |
| #287 · auditoría | El nombre del actor lo ven sólo administradores de organización o de plataforma; el resto no recibe nombre ni clave; el contrato deja de declarar la ruta de Google que no existe. La razón o la solicitud pasan al recurso de dominio y `detail` queda con ids, códigos y contadores | Primera parte hecha el 06-10 por el dueño desde VS Code (5 ficheros; prueba 6 de 6). Falta mover la razón al recurso de dominio |
| #300 | A: política en la base que exija figurar en `platform_admin` | Construcción con migración y RLS |

## Proveedor de IA, cuentas y credenciales

| Decisión | Qué dijo | Qué abre |
|---|---|---|
| #14 · P-27 y #291 | Gemini ratificado, con coste asumido: nivel de pago (`GEMINI_TIER=paid`), sin la bandera de uso de datos, y lista de modelos de respaldo | Configuración del dueño en producción; después, `pnpm smoke:ia` contra el proveedor de pago. **Si ya está aplicado en Railway es NO MEDIDO** |
| #15 · A6 | Tenant real de Auth0 aplicado, con Google | Hecho por el dueño. NO MEDIDO desde aquí |
| #16 y #17 | Credenciales rotadas | Hecho por el dueño. NO MEDIDO desde aquí; la purga del historial, si se planificó, no consta |
| #243 · D-3 | A: cuenta de prueba dedicada en producción, en una organización de prueba sin datos reales; la credencial en el gestor del dueño; el smoke corre en su máquina | Destraba #67 cuando el dueño cree la cuenta |

## Sigue abierto, del dueño

- **#319:** aceptar o no el riesgo de `braces` (sin versión parcheada). Es el único rojo fijo de `pnpm verify`.
- **#320:** D-1 a D-14.
- **#325:** cómo se distingue al observador regional de quien publica financiación; alcance de la observación; desde qué estado se ve un proyecto; de quién es el proyecto; qué es «recursos invertidos»; qué rol llevan las personas de esas organizaciones.
- **#314:** 24 operaciones del API sin pantalla.
- **Producción:** ordenar la migración (0077 a 0084) y el despliegue del API.
