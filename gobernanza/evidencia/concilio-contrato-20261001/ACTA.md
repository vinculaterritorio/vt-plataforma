# Acta de concilio — Brecha contractual del API («68 servidos frente a 211 contratados»)

**Fecha:** 2026-10-01 · **Convoca:** el dueño, por instrucción expresa · **Supervisa:** Claude
**Método:** cinco dictámenes independientes, de sólo lectura, con cobertura con denominador y sección CONTRA. Asiento: LEDGER L-175.

## 1. La afirmación examinada

«La API sirve 68 endpoints reales mientras el contrato (`specs/001-vs01/contracts/openapi.yaml`) define 211 operaciones; faltan 143.»

## 2. Resultado: la afirmación es falsa

| Medida | Valor | Quién lo midió |
|---|---|---|
| Operaciones contratadas | **212** | backend, QA, inventario regenerado |
| Handlers en el código | 212 | backend (lector que resuelve cada `@Controller`) |
| Servidas en producción | **211** | backend; `POST /test/session` sólo existe en pruebas |
| Contratadas y servidas | **211** | backend, inventario |
| Contratadas sin servir (PENDIENTE) | **1**: `GET /auth/login/google` | #287, decisión del dueño |
| Servidas con datos fijos o simulados (PARCIAL/MOCK) | **0** alcanzables en producción | backend, frontend |
| Cobertura de rutas | **211 de 212** | — |

Tres mediciones independientes coinciden. El «68» proviene, con toda probabilidad, de leer al revés el «168 rutas fuera del contrato» de la foto de arquitectura del 23-09-2026, anterior a que #71 completara el contrato (29-09). El inventario generado se regeneró el 01-10 y ya dice 212 / 211 / 0 sin documentar.

No se abrieron 143 issues: no hay 143 endpoints que cablear.

## 3. Veredictos

| Voz | Sobre qué | Veredicto |
|---|---|---|
| Backend / Data-Arch | «el API cumple su contrato» (cobertura de rutas) | `APPROVE_WITH_FINDINGS` |
| BI / Analítica | «la superficie analítica es veraz y respeta small-N» | `APPROVE_WITH_FINDINGS` |
| Frontend / Producto | «la web consume el API real, sin datos simulados ni fijos» | `APPROVE_WITH_FINDINGS` |
| UI/UX | «los estados de carga, error y vacío están resueltos» | **`REJECT`** |
| QA / Contra | «la puerta acredita que el API cumple su contrato» | `APPROVE_WITH_FINDINGS` |

**Veredicto del concilio: `APPROVE_WITH_FINDINGS` sobre la cobertura del contrato; `REJECT` sobre la madurez de los estados de error y carga en pantalla.**

## 4. Lo que sí se encontró

### Corregido en el acto (sin decisión del dueño)
| Hallazgo | Voz | Arreglo |
|---|---|---|
| La supresión complementaria de small-N dejaba pasar varias celdas escondidas que suman menos de k (1 + 1) | BI H-01 | Lo escondido reúne siempre dos o más celdas que suman al menos k |
| Sin red se leía «Failed to fetch»; ante un 502 con HTML, «Unexpected token '<'» | UX H-01 | El cliente HTTP de la web traduce los dos |
| El contrato promete título ≤ 300 caracteres y ni el DDL ni el servicio lo acotaban | BE H-01 | 400 con el campo |
| El OIDC simulado podía arrancar en producción si alguien ponía la variable | BE H-10 | Guarda de `NODE_ENV` |
| Un convenio por vencer en «Mi trabajo» enlazaba a una ruta que no existe | FE-02 | Enlaza a la lista |
| Resto de una segunda implementación OIDC en la web, llamando a una ruta no contratada | FE-03 | Borrado |
| El modelo lento que causó el 503 real y las duraciones de pausa no tenían prueba | QA T-01, T-02 | Pruebas añadidas |
| El inventario de arquitectura seguía diciendo 43 documentadas y 168 fuera | BE H-04 | Regenerado |

### Abierto como issue
| Issue | Qué | Prioridad |
|---|---|---|
| #310 | Fallos de carga pintados como «no hay nada» (19 puntos, 6 pantallas) | P1 |
| #311 | Estados de carga no accesibles y en cascada; selector de archivo nativo | P2 |
| #312 | La puerta valida la forma de la respuesta en 24 de 212 operaciones | P1 |
| #313 | Controles que dan verde de más (rutas huérfanas, ids malformados) | P2 |
| #314 | **Decisión:** 24 operaciones del API sin pantalla | P1 |
| #315 | Superficie analítica: M-07 sin servir, rótulos y cifras en el cliente | P2 |
| #316 | Contrato y tipos: `operationId`, 401 declarados, tipos a mano | P2 |
| #317 | Higiene: tabla sin uso, legado, restricción duplicada, datos simulados muertos | P3 |
| #281 | Ampliada: cuatro canales más reconstruyen `byRegion` | decisión |

## 5. CONTRA (obligatoria)

Qué haría falso este acta:

- **«Cumple el contrato» se acredita sólo para verbo y ruta.** El cuerpo de la respuesta se compara con el esquema en 24 de 212 operaciones (QA). Un módulo entero puede cambiar la forma de su respuesta con la puerta en verde (#312).
- **Todo se midió por lectura y sobre bases locales.** Ninguna voz hizo peticiones HTTP ni abrió el navegador; producción no se midió en este concilio.
- **«Sin datos simulados» vale para el código, no para los datos.** Si una base contiene filas de demostración, la web las pinta como reales. Producción tiene hoy 3 organizaciones y 16 necesidades de demostración.
- **El origen del «68» es una hipótesis**, no un hecho acreditado.
- **Las cuentas de frontend salen de búsquedas por patrón**: los 19 puntos de #310 pueden ser más.
- **El supervisor cargó la máquina con las cinco auditorías a la vez** y la puerta se negó a correr; después el equipo se suspendió a mitad de otra corrida. La verificación autoritativa que respalda este asiento es la que figura en L-175, no una anterior.

## 6. Decisiones que quedan en manos del dueño

- #314: qué operaciones sin pantalla reciben pantalla y cuáles se retiran.
- #287: servir o retirar `GET /auth/login/google`.
- #281 (ampliada): si el directorio de organizaciones es público por diseño o lleva umbral.
- #315: nombrar a la organización más conectada; criterio único para totales entre organizaciones.
