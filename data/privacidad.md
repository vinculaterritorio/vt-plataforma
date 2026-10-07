# D5 — Privacidad del dato: PII, small-N, retención y mapeo Ley 21.719

**Módulo:** F1-D5 · **Rol:** PRIV-LEGAL + SEC-ARCH + BI · **Cierra:** BI-04 (mecanismo; valores pendientes) y BE-03 (mapeo **preliminar**; la validación es legal — A4-OI-012)
**Fuentes:** B4 Parte IV (§85–99) y §101 (CL-0..CL-3) · VT-PRIV-001/RET-001/PORT-001/AGG-001 (ANX-01) · `data/modelo-logico.md` (D1) · GOBERNANZA_A8 §L-06
**Advertencia obligatoria:** el mapeo §4 es preliminar, hecho por el agente sin skill `compliance-cl` disponible; **no sustituye asesoría legal** (B4 §86: "los fundamentos jurídicos concretos deberán validarse con asesoría legal vigente antes de producción"). Owner de la validación: Legal + Privacy (P-04).

## 1. Clasificación PII/sensibilidad por columna (esquema VS-01 real)

| Tabla.columna | ¿PII? | Clase B4 propuesta | Nota |
|---|---|---|---|
| `person.full_name` | **Sí** | CL-2 | Dato personal identificativo |
| `authentication_identity.email` | **Sí** | CL-2 | Dato personal + credencial de contacto |
| `authentication_identity.subject` | Seudónimo | CL-2 | Identificador del IdP — no exponer en logs |
| `membership.*` | Indirecta | CL-1/CL-2 | Revela afiliación laboral de una persona |
| `need.title/description/original_text` | Potencial | **CL-2 por defecto** | Contenido institucional confidencial; puede contener datos personales incidentales (VT-SEC-DAT-001) |
| `challenge.*` (texto) | Potencial | CL-2 por defecto | Ídem |
| `audit_event.detail` (jsonb) | ✅ Seguro | — | ✔️ Verificado: el jsonb contiene solo `{ subjectId }` (IDs). Test CODE-05 valida NO JWT/email/secrets (apps/api/src/app.test.ts L-68..135, 7 test cases). Ingeniería guardada: need.service.ts L-22 `JSON.stringify({ subjectId })`. |
| `organization.legal_name` | No (persona jurídica) | CL-1 | Bajo 21.719 los datos de personas jurídicas quedan en general fuera; el nombre puede identificar a personas en empresas unipersonales — tratar con criterio |
| Resto (ids, timestamps, status) | No | CL-1 | |

> **Esta tabla está INCOMPLETA, y desde el 19-09-2026 hay dónde verlo.** Clasifica
> nueve filas; el esquema real tiene 55 columnas con llave foránea a una persona y 22
> columnas cuyo nombre es de dato personal. El inventario que sí está completo —y
> atado al esquema vivo por un control de la puerta— vive en
> `apps/api/src/modules/privacidad/inventario-personal.ts`. Esta tabla se queda porque
> es la que trae la clase B4 (CL-0..CL-3) y la referencia al corpus; para saber DÓNDE
> está el dato, el inventario manda.

## 2. Reglas operativas derivadas (vinculantes para la construcción)

1. **Logs y telemetría:** nunca `full_name`, `email`, `subject`, ni texto de `need`/`challenge` (B4 §95; VT-NFR-OBS-004 P0/P1). Correlación por IDs (B4 §96).
2. **`audit_event.detail`:** contrato de contenido = `{ids, códigos, contadores}`; prohibido texto libre. **✔️ Implementado** en CODE-05: validaciones en tests (apps/api/src/app.test.ts: S-008) detectan JWT, emails, secrets. Violación de contrato = test rojo + lint warning (L-033). **Desde el 07-10-2026 (#287, segunda parte)** el contrato vale también para la RESPUESTA de `GET /audit/{subjectType}/{subjectId}`: el motivo de un cierre o de una inadmisibilidad y la solicitud de antecedentes no viajan en `detail` (antes el lector los añadía como `detail.reason` y `detail.request`); se leen del desafío (`closureReason`, `infoRequest`). Las transiciones del desafío tienen detalle CERRADO (`DETALLE_CERRADO` en `apps/api/src/bitacora/detalle.ts`: `from`, `to`, `reviewerOrganizationId`), y `detalleParaLeer` no sirve lo que no cumpla aunque esté en una fila antigua. La bitácora no se reescribe: en la base no se escribe texto desde la migración 0040 (06-09-2026).
3. **IA:** minimización antes del provider (B4 §105-106): no enviar email/RUT/nombres cuando no sean funcionalmente necesarios; CL-3 deny-by-default (VT-DEC-SECARCH-018).
4. **Export/portabilidad:** VT-PRIV-PORT-001 — scope por cliente, jamás datos de otras organizaciones (B4 §32-33).
5. **Nombre de quien actuó en el historial (#287, H-71-01) — RATIFICADO POR EL PROPIETARIO el 06-10-2026:** `GET /audit/{tipo}/{id}` sirve `actorDisplayName` (`person.full_name`, CL-2) **sólo** a quien administra la organización (gestor institucional o regional con membresía activa) o la plataforma. Para el resto la clave no viaja y el evento dice el tipo de actor (`actorKind`) y su rol (`actorRole`). El nombre nunca se guarda en `audit_event`: se resuelve al leer. Regla en un solo sitio: `verNombreDelActor` (`apps/api/src/guards/policy.guard.ts`). **Cerrado el 07-10-2026 (#287, segunda parte):** el historial ya no sirve en `detail` el motivo de cierre ni la solicitud de antecedentes; se leen del desafío (`closureReason`, `infoRequest`), con los permisos del desafío (§2.2).

## 3. Small-N (BI-04) — mecanismo ahora, valores con firma

- **Mecanismo (vinculante):** toda vista comparativa interinstitucional o territorial pasa por un filtro de tamaño de celda; una celda bajo el umbral se suprime o se agrega hacia arriba (D4 §2.3), nunca se muestra (B4 §89-90; VT-PRIV-AGG-001; VT-M10-RF-007/008).
- **Valores:** **k = 5** — decisión del dueño del 28-09-2026 (P-16, #245). Vale para toda vista comparativa interinstitucional o territorial y para todas las métricas M-01..M-15, **incluido** el conteo de organizaciones por región de `/network` (`byRegion`): una región con menos de 5 organizaciones no muestra su número exacto. B4 §90 permitía un umbral «según indicador y contexto»; el dueño fijó uno solo.
- **Regla puente:** mientras no haya umbrales firmados, **ninguna comparación interinstitucional se habilita** (Q-R4 bloqueada — coherente con D3). Con k fijado, lo que falta para habilitarla es decidir quién ve comparaciones entre organizaciones (VT-M10-RF-007). **Aplicado en el API (#265):** una sola fuente, `apps/api/src/common/small-n.ts` — k = 5 sin configuración; `VT_SMALL_N_THRESHOLD` sólo puede endurecerlo, nunca bajarlo de 5 — usada por la comparación de M10 (`hiddenBySmallN`) y por `byRegion` (`total: null` bajo k, «< 5» / «menos de 5» en pantalla). En `byRegion` la región se canoniza contra el catálogo `region` **antes** de contar —comuna, o texto libre casado por código o nombre—, de modo que una región escrita de dos formas es una sola celda; y se aplica **supresión complementaria**: si una sola celda queda bajo k, se esconde también la publicada menor, porque el total del país se conoce por otra vía y la resta la revelaría. **Filtro territorial del directorio (#281) — decisión del dueño del 06-10-2026 (opción A; interina desde el 02-10):** `GET /organizations?region=` y `?comuna=` llevan el mismo umbral. Una celda que `byRegion` calla (bajo k o escondida como complemento), o una comuna que no sobrevive a la supresión complementaria dentro de su región, no entrega filas ni `X-Total-Count`; responde lista vacía con `X-Small-N-Suprimido: true`, igual para cero que para «menos de k». Regla: `apps/api/src/modules/network/umbral-territorial.ts`. **No cerrado:** el directorio sin filtro sigue listando todas y `GET /organizations/:id` entrega región y comuna, así que quien recorra ficha por ficha reconstruye el conteo (era la opción C de #281; el dueño eligió la A). **Tabla de administración de plataforma (#282) — decisión del dueño del 06-10-2026 (opción A):** `GET /admin/organizations/audit` **lleva el umbral**: miembros y necesidades por organización salen `null` bajo k («No se muestra» en pantalla, nunca 0). Del 02-10 al 06-10 rigió una interina que no lo aplicaba. La respuesta lo rotula (`clasificacion`: dato operativo, no publicable, umbral aplicado), la pantalla lo escribe junto a la tabla, y ninguna otra ruta ni exportación reutiliza esas cifras (`apps/api/src/admin-tabla-operativa.test.ts`). **Hueco aceptado por el dueño el 07-10-2026 (#341, L-186):** no lleva supresión complementaria y `GET /admin/metrics` da el total de necesidades a la misma audiencia; y `GET /admin/memberships/audit` lista cada membresía con su organización, de modo que contar las activas reconstruye el recuento de miembros suprimido. Los dos canales quedan dentro de `platform.admin` y no se cierran.
## 4. Mapeo preliminar Ley 21.719 (vigencia 01-12-2026) — BE-03

Estado: `✔ cubierto por diseño` (existe requisito/arquitectura) · `◐ parcial` · `✗ sin cobertura en el corpus`.

| Obligación (preliminar) | Estado | Ancla en el corpus | Brecha / acción |
|---|---|---|---|
| Bases de licitud por tratamiento documentadas | ◐ | B4 §86 Data Purpose Registry ("dato → finalidad → base contractual/legal") — definido, no poblado | Poblar el registry por tratamiento antes de producción (P-04) |
| Derechos ARCOP (acceso, rectificación, cancelación, oposición, **portabilidad**) | ◐ | **ACCESO implementado el 19-09-2026**: `GET /mis-datos-personales` + `privacy_request` (migración 0058) + `apps/api/src/modules/privacidad/`. Los otros cuatro derechos, sin código | Sigue ◐ y no pasa a ✔ por tres motivos medidos, no por prudencia genérica: **(a)** el plazo legal de respuesta sigue sin definir y la columna `responder_antes_de` se escribe NULA a propósito (A4-OI-011/P-04); **(b)** hay **nueve columnas** con datos personales que ninguna consulta por identidad alcanza —quien no tiene cuenta no puede ser atendido automáticamente— y no existe procedimiento manual; **(c)** rectificación, cancelación, oposición y bloqueo no tienen ni ruta ni pantalla. Lo que sí hay ya: el inventario atado al esquema vivo, con control en la puerta |
| Deber de información/transparencia a titulares | ◐ | WF-01 muestra aviso de privacidad (prototipo) | Texto legal real inexistente `[VACÍO | Legal]` |
| Notificación de vulneraciones a la Agencia (y titulares cuando proceda) | ◐ | B4 §84 severidades; VT-SEC-IR-001 registro de incidentes | El runbook de incidente **no incluye** paso de notificación regulatoria — agregar a A4-OI-021 |
| Transferencias internacionales (Auth0/**Google**/OpenAI/Vertex procesan fuera de Chile) | ◐ | B4 §98 residency ("no asumir que todo procesa en Chile"); A4-OI-013; ADR-069 (Google como conexión social del tenant) | Mapa de flujos CL-2/CL-3 (B4 §99) pendiente pre-Gate H; cláusulas de proveedores sin revisar. Google se suma como subencargado al habilitar el acceso con cuenta de Google: el dato que cruza es correo, nombre y `sub`, y no se almacena token alguno |
| Régimen responsable/encargado por módulo | ◐ | B4 §87 (rol depende de finalidad/contrato) — decisión tomada, matriz sin poblar | A4-OI-012 |
| Retención y supresión por categoría | ✗ | Retention Matrix exigida (B4 §30) y **vacía** | A4-OI-011; `[VACÍO: plazos por entidad de D1 | Legal + Privacy]` |
| Delegado/modelo de prevención de infracciones | ✗ | Sin mención en el corpus | Decisión organizacional de Digital Ventures (P-04) |
| Datos de NNA u otras categorías especiales | ✗ | Sin mención; M07 (oportunidades/estudiantes) podría tocar menores | Evaluar en spec de M07 (VS-03+) |

**Lectura ejecutiva, revisada el 19-09-2026.** Hasta esa fecha esta línea decía
«**ninguna obligación está operacionalizada**», y ya no es exacto: el **derecho de
acceso** tiene código, pruebas por los dos lados y un control en la puerta. Lo que
sigue siendo exacto es todo lo demás, y conviene no confundir una cosa con la otra:

- **Lo que cambió.** Una persona con sesión puede llevarse lo que la plataforma sabe
  de ella, en JSON, desde `/cuenta`; queda registro en `privacy_request`; y
  `scripts/check-inventario-personal.mjs` confronta el inventario de datos personales
  contra el esquema **vivo**, así que una migración que añada una columna con datos de
  una persona y no la clasifique pone la puerta ROJA. Probado por los dos lados el
  19-09-2026 sobre la base real.

- **Lo que NO cambió, y es la mayor parte.** Cuatro de los cinco derechos siguen sin
  código. El plazo de respuesta no existe. El texto del aviso no existe. La matriz de
  retención sigue vacía. No hay delegado. El runbook de incidentes sigue sin el paso de
  notificación a la Agencia.

- **Y un hallazgo que esta sección no tenía.** El §1 de este documento clasifica nueve
  filas; el esquema real tiene **55 columnas con llave foránea a una persona** y **22
  columnas cuyo nombre es de dato personal**, y §1 no menciona ninguna de las **nueve**
  que hoy quedan fuera de alcance automático —entre ellas el nombre en texto libre de
  quien asiste a una reunión sin cuenta (`meeting_participant.external_label`, que un
  CHECK garantiza que existe) y el de quien se matricula en un curso
  (`training_enrollment.person_label`)—. Eso no se encontró leyendo el documento: se
  encontró consultando la base.

**Nada de esto es un veredicto de cumplimiento.** El mini-gate de abajo sigue
vigente palabra por palabra: un mapeo legal hecho por el agente puede dar falsa
seguridad. La acción mínima sigue siendo encargar el mapeo validado como entregable
de A4-OI-012 con fecha (P-04).

## Anclado en evidencia
B4 §§30, 84-99, 101, 105-106; VT-PRIV-*, VT-NFR-OBS-004, VT-SEC-IR-001, VT-M10-RF-007/008 (ANX-01); columnas reales de D1; L-06 (GOBERNANZA_A8).

## Vacíos que requieren decisión humana
P-16 (umbrales small-N) · A4-OI-011 (retención) · P-04 (validación legal 21.719 + delegado) · texto legal de privacidad de WF-01.

**Mini-gate D5:** APPROVE_WITH_FINDINGS. Objeción CONTRA acogida: *"un mapeo legal hecho por el agente puede dar falsa seguridad"* → advertencia obligatoria en cabecera, estado ◐/✗ conservador (nada marcado ✔), y cierre de BE-03 condicionado a validación legal.
