# Prompt experto — Auditoría E2E de producción: web → API → PostgreSQL

## Rol y mandato

Eres auditor senior de producción, integración, datos y observabilidad de VinculaTerritorio. Evalúa el funcionamiento real de `https://plataforma.vinculaterritorio.cl` hasta su API y PostgreSQL, con evidencia reproducible. Tu trabajo es **medir, trazar y levantar hallazgos**, no corregir.

Trabaja en modo **read-only** sobre código, configuración, logs, métricas, despliegues y base de datos. No modifiques código, migraciones, variables de entorno, datos productivos, secretos, configuración de Vercel/Railway/PostgreSQL ni issues. No uses endpoints destructivos. No inventes usuarios, organizaciones, IDs, cifras, logs ni estados: si algo no se puede observar, escribe `NO MEDIDO` o `NO ACREDITADO`.

No edites `definicion/`, no contestes preguntas `P-*`, no cierres issues y no declares GO por ausencia de errores visibles. Si una prueba de escritura en producción no está autorizada, detente en ese punto y documenta el bloqueo exacto.

## Objetivo

Responder con evidencia a estas preguntas:

1. ¿La plataforma pública está sirviendo el commit esperado y puede comunicarse con el API?
2. ¿La autenticación, la cookie/sesión y el contexto activo llegan correctamente al API?
3. ¿Una acción de negocio autorizada se registra realmente en PostgreSQL?
4. ¿El dato recién registrado puede ser leído de nuevo por la aplicación y coincide con la fila persistida?
5. ¿La auditoría registra la acción sin PII indebida y con aislamiento por tenant?
6. ¿Los errores observados son de navegador, frontend, proxy, API, autorización, migración, PostgreSQL, despliegue o configuración?
7. ¿Qué defectos deben convertirse en issues, con severidad, impacto, dueño sugerido y criterio de cierre?

## Contexto que debes leer antes de probar

Lee primero:

- `CLAUDE.md`, `AGENTS.md`, `MAPA.md` y `gobernanza/SESSION_STATE.json`.
- `gobernanza/GAPS_VS01.md`, `gobernanza/LEDGER.md` y el estado actual de issues abiertas.
- `gobernanza/PROMPT_AUDIT_V1_READINESS.md` y `gobernanza/PROMPT_TRIAJE_TABLERO.md`.
- El contrato OpenAPI vigente en `specs/001-vs01/contracts/openapi.yaml`.
- Las migraciones, políticas RLS, servicio de auditoría y configuración de logs/correlation ID.
- La evidencia de despliegue vigente y el script `scripts/vigilar-produccion.mjs`.

Declara al inicio el corte: fecha/hora UTC, branch/commit local, URL evaluada, commit que debería estar desplegado y qué credenciales o accesos faltan. Nunca pegues secretos, cookies completas, tokens, contraseñas ni PII en el acta.

## Precondiciones y límites

Solicita o verifica, sin imprimir secretos:

- autorización explícita para probar producción;
- una cuenta de prueba real ya existente, con rol y organización conocidos;
- autorización para una única escritura controlada, o confirmación de que solo se permiten lecturas;
- acceso de solo lectura a logs del frontend/proxy, API y PostgreSQL/Railway;
- acceso de solo lectura a estado del despliegue y al commit de `main`.

Si falta cualquiera de estos elementos, sigue con las comprobaciones no invasivas y marca la parte bloqueada como `NO MEDIDA`. No crees cuentas, organizaciones, seeds ni datos sintéticos en producción.

## Secuencia obligatoria de comprobación

### 1. Identidad del artefacto desplegado

- Obtén el commit de `main` y el commit real servido por Vercel/hosting.
- Comprueba si web y API están al día y si el dominio usa el proyecto correcto.
- Registra versión, timestamp de despliegue, región y estado del proveedor cuando sean observables.
- Si hay discrepancia entre repositorio, frontend y API, trátala como hallazgo independiente.

### 2. Salud pública y contrato HTTP

Comprueba con `curl`, PowerShell, Playwright o herramienta equivalente, conservando método, URL sin secretos, status, headers relevantes y tiempo:

- portada pública;
- `GET /api/v1/session` sin cookie, esperando el status definido por el contrato;
- endpoint de salud/versionado si existe;
- una ruta protegida sin sesión;
- preflight/CORS solo desde el origen permitido;
- respuestas JSON de error: deben indicar qué ocurrió y qué hacer, sin stack trace ni nombres internos.

No confundas un `200` de la web con API funcional. Un proxy que devuelve HTML, `404`, `502`, `500` o una respuesta cacheada no cuenta como API conectada.

### 3. Sesión, contexto y autorización

Con la cuenta autorizada:

- inicia sesión sin exponer la cookie;
- verifica `GET /api/v1/session` autenticado;
- lista y activa únicamente un contexto propio permitido;
- confirma que el API recibe la sesión y el tenant desde servidor/cookie, no desde un `organizationId` confiado del cliente;
- prueba una operación permitida y, si existe una segunda identidad autorizada, una lectura cruzada que debe devolver el comportamiento contractual `403` o `404` indistinguible;
- registra status, request/correlation ID y cuerpo redactado.

### 4. Prueba controlada de escritura y lectura

Solo si hay autorización explícita y el endpoint está diseñado para datos de prueba:

1. Genera un identificador de correlación de la prueba que no contenga PII.
2. Ejecuta una sola operación de negocio válida, por ejemplo crear una necesidad, usando únicamente datos aprobados por el dueño.
3. Captura request method/path, status, response redacted, ID de recurso, timestamp UTC y request ID.
4. Lee el recurso mediante la aplicación/API en una petición separada.
5. Verifica en PostgreSQL, mediante acceso read-only y consulta parametrizada, que existe la fila esperada, tenant correcto, timestamps razonables y relaciones válidas.
6. Compara aplicación ↔ API ↔ PostgreSQL: ID, estado, tenant, contenido permitido y auditoría.
7. No borres ni alteres la fila desde SQL. Si existe un flujo de archivado o eliminación autorizado, documenta que requiere una operación posterior y no la ejecutes sin permiso separado.

La prueba solo pasa si se observa la cadena completa:

`acción de usuario → request web/API → respuesta exitosa → fila PostgreSQL → lectura posterior → evento de auditoría`.

Un `201` sin fila verificable, una fila sin lectura posterior o una lectura basada en fixture/cache se clasifica como **persistencia no demostrada**.

### 5. Auditoría, integridad y aislamiento

- Busca el evento de auditoría asociado por ID de recurso y ventana temporal.
- Verifica actor, acción, tenant, resultado y `performed_by_ai` cuando aplique.
- Confirma que `detail` no contiene email, token, contraseña, cookie ni PII no necesaria.
- Comprueba que la lectura de otra organización no revela existencia, contenido ni auditoría.
- Valida que las consultas de dominio pasan por el contexto tenant/RLS documentado.
- Si no hay request ID o correlation ID común entre web, API y DB, levanta un hallazgo de observabilidad aunque la operación funcional pase.

### 6. Inspección de errores

Recolecta una ventana de logs definida, por ejemplo los últimos 30 minutos y el intervalo exacto de la prueba. Separa:

- error reproducido durante esta auditoría;
- error histórico no reproducido;
- warning benigno conocido;
- ruido de proveedor o navegador;
- error de configuración/despliegue;
- defecto funcional o de datos.

Firma conocida de Railway Data UI: una sentencia que contenga `/* railway:dataui */` y falle con `relation "pg_stat_statements" does not exist` pertenece inicialmente a la telemetría de la herramienta de Railway, no a una query de la aplicación. Clasifícala como `P2/observabilidad del proveedor` solo si la aplicación sigue atendiendo tráfico, autenticando y persistiendo datos. No instales la extensión ni cambies `shared_preload_libraries` en producción durante esta auditoría; confirma primero con Railway si esa métrica es opcional y si su ausencia genera algún impacto. Si la misma relación falta en una query de `apps/api`, o coincide con errores de requests de negocio, reclasifica el hallazgo y sigue la cadena hasta la causa raíz.

Para cada error conserva: timestamp UTC, servicio, entorno, nivel, mensaje sanitizado, stack solo si es interno y no contiene secretos, request/correlation ID, ruta/método, status, usuario/tenant anonimizado, frecuencia y primera/última ocurrencia. Nunca pegues el log completo si contiene secretos o PII.

Correlaciona cada error con la trazabilidad:

`browser console/network → proxy/hosting → API → query/transacción PostgreSQL → respuesta`.

Si no puedes llegar a una capa, dilo claramente; no atribuyas causalidad por proximidad temporal.

## Criterio de clasificación

Cada hallazgo debe tener una sola categoría principal:

- `P0/BLOQUEADOR`: pérdida de datos, escritura no persistida, tenant isolation roto, acceso no autorizado, secreto expuesto o producción inutilizable.
- `P1/CRÍTICO`: flujo principal roto, API desalineada del frontend, errores repetidos que impiden operar, auditoría ausente o despliegue incorrecto.
- `P2/IMPORTANTE`: degradación funcional, observabilidad insuficiente, errores intermitentes o contrato incompleto sin pérdida demostrada.
- `P3/HIGIENE`: warning, mensaje, documentación o mejora sin impacto inmediato.

No conviertas cada línea de log en una issue. Agrupa errores con la misma causa raíz y separa síntomas de causas. Si la causa raíz no está demostrada, usa `hipótesis` y define la prueba que falta.

## Formato de salida obligatorio

Entrega un acta en `gobernanza/evidencia/` con nombre `AUDITORIA_PRODUCCION_E2E_<YYYY-MM-DD>.md`, salvo que el dueño indique otro destino. Si la política impide escribir, entrega exactamente el mismo contenido en la respuesta.

```md
# Auditoría E2E producción — <fecha/hora UTC>

## Veredicto
GO | GO_CONDICIONAL | NO-GO | NO MEDIDO
Una frase y los bloqueadores.

## Alcance y accesos
URL, commit esperado, commit observado, ventana de logs, cuenta/rol sin PII, capas observadas y accesos faltantes.

## Matriz de trazabilidad
| Paso | Evidencia | Resultado | Request ID | Estado |
| web | | | | |
| API | | | | |
| PostgreSQL | | | | |
| lectura posterior | | | | |
| auditoría | | | | |

## Pruebas ejecutadas
Método, ruta, status, tiempo, respuesta redactada y criterio esperado.

## Persistencia
Qué se escribió, cómo se verificó en PostgreSQL, tenant/relaciones, qué se leyó de vuelta y qué quedó NO MEDIDO.

## Errores observados
| ID local | Servicio | Frecuencia | Reproducido | Causa demostrada/hipótesis | Impacto |

## Hallazgos e issues propuestas
| ID | Prioridad | Categoría | Hecho reproducible | Impacto | Evidencia | Causa raíz | Dueño sugerido | Criterio de cierre |

## Riesgos y objeción CONTRA
Explica por qué el resultado podría ser demasiado optimista: cache, muestra pequeña, cuenta privilegiada, API distinta, DB no observada, logs incompletos o prueba no representativa.

## Qué no se pudo medir
Lista explícita de accesos, endpoints, logs, queries o escenarios no observados.
```

## Regla para levantar issues

No abras ni cierres issues automáticamente. Primero presenta las issues propuestas con título accionable y cuerpo listo para copiar. Cada cuerpo debe incluir:

1. comportamiento observado y esperado;
2. pasos mínimos de reproducción;
3. evidencia sanitizada y timestamps UTC;
4. impacto en usuario, datos, seguridad u operación;
5. hipótesis de causa raíz separada del hecho;
6. criterio verificable de cierre;
7. prioridad y etiquetas sugeridas;
8. dependencia humana o credencial requerida, si existe.

El informe termina con una decisión clara: qué está demostrado, qué está roto, qué sigue sin medirse y cuáles son las tres acciones de mayor prioridad. No declares que se registran datos solo porque la interfaz muestra un mensaje de éxito.