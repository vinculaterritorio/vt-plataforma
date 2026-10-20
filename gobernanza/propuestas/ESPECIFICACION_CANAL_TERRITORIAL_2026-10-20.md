# Especificación — Canal territorial de ingesta

**Fecha:** 2026-10-20 · **Estado:** especificación vigente del piloto · **Versión:** 1.1 (enmienda de localización, segmentación y contacto)
**Audiencia:** equipo de plataforma (backend, frontend, asistencia), gobernanza y VCM UNACH
**Origen:** `PROPUESTA_CANAL_TERRITORIAL_2026-10-19.md` (sigue siendo el pedido del 19-10; no se reescribe)
**Detalle ejecutable:** `specs/005-canal-territorial/` (spec-kit 1.2.1, constitución `.specify/memory/constitution.md` 1.0.0)
**Rama:** `claude/005-canal-territorial`

Esta especificación fija cómo entra una necesidad comunal a VinculaTerritorio. La plataforma que ya existe no se duplica. El ciclo necesidad → desafío → emparejamiento → proyecto → indicador permanece. Lo nuevo es la puerta de entrada y quién puede usarla.

---

## 1. De la propuesta a lo cerrado

La propuesta del 19-10 hacía tres preguntas. Las respuestas de fondo se mantienen. Tres puntos de esa propuesta quedaron precisados el 20-10 y mandan sobre el texto anterior.

| Pregunta de la propuesta | Lo que queda |
|---|---|
| ¿Otra plataforma? | No. Un solo sistema, la misma máquina de estados `draft → structured → converted → archived`. |
| ¿Un producto para comunidades? | No. Un tipo de organización `territorial` dentro de VinculaTerritorio. |
| ¿Cómo, en tecnología? | Tres bordes: formulario, archivo y tipo de organización. Más el mandato de quien valida. |

| Punto del 19-10 | Decisión del 20-10 | Efecto |
|---|---|---|
| Formulario público, sin decir quién es el autor | **Q1 = A.** El gestor entra con una cuenta ya vinculada a su organización territorial. La sesión fija la organización. El navegador no crea organizaciones ni envía un `organizationId` con autoridad. | El alta anónima queda fuera. Dar de alta la organización y la membresía es un paso previo de la administración de la plataforma (el camino que ya existe, migración 0113). |
| «Actor territorial» como rol nuevo | El tipo nuevo es `territorial`. El rol de membresía es el que ya existe: `gestor_regional`. El catálogo de roles sigue en tres. | Lo exige la regla de que el rol va atado al tipo (0085, ampliada por la 0118). |
| Visibilidad «comuna/ecosistema» elegida en el formulario | **Q2 = A.** En el piloto valida sólo UNACH (VCM). La Secretaría Técnica no valida. El formulario guarda un deseo. La visibilidad que manda la fija UNACH al admitir. Por defecto es la de ecosistema que ya existe. Público sólo si UNACH lo marca. | No se inventa un nivel de visibilidad «comuna». |
| Deduplicación por similitud de texto «sobre un umbral» | **Q3 = A.** No hay umbral numérico. Misma comuna y mismo sector dejan la fila como candidata a fusionar. Una persona decide. No se crea el segundo borrador. | El archivo entra en esta misma especificación, no como puente aparte. |
| «La Seremi ya lee el territorio filtrando por comuna» | Quien observa (`organization.kind = estado`) conserva la regla ya instalada: no filtra el listado por comuna ni por territorio. Este canal no le abre esa lectura ni le muestra el correo ni el texto que UNACH no haya abierto. | La frase de la sección 3 de la propuesta, citada sobre `need.service.ts`, no se convierte en un filtro nuevo. |
| Plazo de la observación, licencia de 48 UF y sublicencias | Siguen fuera del código. Se firman en el protocolo de piloto, antes de abrir la puerta en producción. | Esta especificación no las concede ni las niega. |

---

## 2. Quién hace qué

| Actor | Qué puede | Qué no puede |
|---|---|---|
| Gestor de una organización `territorial` | Dejar una necesidad en borrador desde el formulario, con sesión. El texto queda como lo escribió. | Elegir quién la ve, convertirla en desafío, crear la organización desde el formulario. |
| UNACH (VCM), con mandato vigente | Ver la cola, pedir antecedentes, admitir fijando la visibilidad, archivar, cargar el archivo y resolver candidatas. | — |
| Secretaría Técnica | Nada de este piloto, salvo que más adelante tenga un contrato propio. Ese contrato no está en esta especificación. | Validar borradores del canal. |
| Organismo `estado` (Seremi u otro observador) | Leer lo que su regla de observación ya permite, cuando la ficha está abierta. | Crear, validar, cargar archivo, filtrar por comuna, ver el correo o el texto cerrado. |
| Administración de la plataforma | Dar de alta la organización territorial y su membresía, y mantener la fila de mandato. | — |

El contacto obligatorio es el correo de la organización. El nombre y el cargo de la persona no son obligatorios. Ese correo no va a los registros de auditoría ni a la ficha de quien observa.

---

## 3. Flujo

```
 Administración de la plataforma
        da de alta la organización territorial y su membresía
        |
        v
 Gestor (sesión, kind territorial)
        formulario  ──►  necesidad en borrador
        archivo CSV ──►  una fila válida = un borrador
                          misma comuna + mismo sector = candidata, sin segundo borrador
        |
        v
 UNACH (VCM)
        pide antecedentes  (sigue en borrador)
        admite             (structured; visibilidad de ecosistema, o pública si lo marca)
        archiva
        |
        v
 Camino que ya existe: desafío, emparejamiento, proyecto, evidencia, indicador
```

La asistencia que estructura el texto sigue siendo una sugerencia. Si no responde, el borrador queda guardado. Una persona acepta, corrige o descarta. El gestor no «llena la plataforma»: escribe, y UNACH dispone.

Un envío repetido del mismo formulario en pocos segundos produce un solo borrador. Una fila inválida del archivo se rechaza con el motivo y el resto del archivo sigue. El informe cuadra: creadas + rechazadas + candidatas = filas del archivo.

---

## 4. Qué se guarda

Sobre la necesidad que ya existe se añaden los datos del canal. Las necesidades de hoy nacen con origen `plataforma` y no cambian de significado. La enmienda 1.1 suma el lugar, la segmentación y el contacto separado.

| Dato | Regla |
|---|---|
| Origen | `plataforma`, `canal_formulario` o `canal_archivo`. |
| Deseo de visibilidad | Lo que el gestor marcó (`private`, `ecosystem` o `public`). No es la visibilidad vigente. Al nacer, la visibilidad vigente sigue en privado. |
| Sector | Uno del catálogo: salud, educación, vivienda, medioambiente, personas mayores, juventud. Ampliar el catálogo es un dato, no un cambio de regla. |
| Correo de la organización | Obligatorio en el canal. No se publica al observador. |
| Afectados estimados | Entero o vacío. Vacío no se muestra como cero. Un agregado sigue la regla small-N ya vigente (suelo 5). La supresión vale para tableros y exportaciones. El registro se guarda igual. |
| Región y comuna | Catálogo en cascada. En el piloto la región parte en Ñuble. La comuna es la clave, con el código que el catálogo ya tiene (cinco dígitos, por ejemplo 16101). |
| Ámbito, localidad y punto | Opcionales. Urbano, rural o área indígena; un texto de localidad; un punto del lugar. Describen el territorio. El formulario avisa: «No registrar datos de personas, solo del lugar». |
| Tipo de beneficiario y urgencia | Obligatorios. Beneficiario: personas, familias, organizaciones o el territorio. Urgencia: baja, media o alta. |
| Programa de levantamiento | Opcional: diagnóstico de las 21 comunas, levantamiento propio u otra. Nombra el estudio. No autoriza a la Seremi a cargar necesidades. |
| Contexto y aporte de la comuna | Opcionales. Desde cuándo existe el problema, y qué puede aportar la comuna. |
| Etiquetas finas | Las sugiere la asistencia a partir del texto. Quedan pendientes hasta que UNACH las confirme. |
| Versión del formulario | Automática, no visible. Junto con la fecha de creación permite comparar después instrumentos distintos. Esta enmienda es `2026-10-20.1`. |
| Correo institucional | Identificador del registro. Si cambia el gestor, el registro sigue en la organización y la comuna. |
| Nombre y cargo | Opcionales, con el aviso «Opcional, solo para contacto directo sobre este registro». Se guardan fuera del cuerpo de la necesidad. Quien observa no los recibe. |
| Declaración | Obligatoria para enviar: «Declaro que esta información se entrega para gestionar necesidades territoriales en VinculaTerritorio y puedo solicitar su actualización o eliminación». Sin ella no hay borrador. |

La unidad académica no se pide aquí. La propone el emparejamiento que ya existe.

El plazo de doce meses para revisar el nombre y el cargo queda propuesto. No hay borrado automático hasta que el protocolo de piloto lo confirme. El mapa de calor no se construye en este canal: los campos de lugar dejan el registro listo para ese estudio.

Organizaciones. El tipo `territorial` entra al lado de `empresa`, `universidad`, `operador` y `estado`. Su rol de membresía es `gestor_regional`. La comuna es un código CUT del catálogo que ya existe. En la carga, la organización dueña de una fila se reconoce por tipo territorial y código de comuna. Si esa organización no existe, la fila se rechaza con el motivo.

Mandato. Una fila dice qué organización valida y si el mandato está vigente. En el piloto esa fila es UNACH. Cambiar de validador es cambiar la fila, no el código.

Carga. Un lote y sus filas. Por defecto el lote es un ensayo y no escribe. Aplicar es un acto explícito. Cada fila queda creada, rechazada o candidata. Fusionar una candidata vincula sin copiar ni borrar el borrador que ya estaba.

---

## 5. Criterios para dar el canal por construido

| Id | Criterio |
|---|---|
| SC-001 | Quien conoce el problema completa el formulario en menos de tres minutos cuando los datos obligatorios están a mano. |
| SC-002 | El 100 % de los borradores del canal conservan el texto enviado. |
| SC-003 | El 0 % de esos borradores cambia de visibilidad o de estado por acción del gestor. |
| SC-004 | En una carga mezclada, creadas + rechazadas + candidatas = filas, y ninguna fila válida se pierde en silencio. |
| SC-005 | Quien observa no obtiene el correo ni el texto de un borrador que UNACH no abrió. |

Las metas del piloto de treinta días (21 comunas, 80 % a `structured` en cinco días hábiles, mapa de capacidades de UNACH, diez emparejamientos, un caso multi-comuna) miden el piloto. No sustituyen la tabla de arriba para dar el software por terminado.

---

## 6. Qué ya está hecho y qué falta

Hecho en esta rama, commit `6682dc98`, issue [#431](https://github.com/vinculaterritorio/vt-plataforma/issues/431) cerrada:

- Migración `0118_territorial_va_atado_a_gestor_regional.sql`, sellada.
- El tipo `territorial` existe y `vt_rol_que_corresponde_al_tipo('territorial')` devuelve `gestor_regional`.
- El espejo está en `packages/contracts/src/tipo-de-organizacion.ts`.
- La prueba de rol y tipo pasó 26 de 26 contra la base local de desarrollo.
- La 0118 no abre todavía el alta de necesidades para una organización territorial. El disparador que exige empresa sigue igual. Eso es la tarea siguiente de base, no un olvido de la 0118.

Aún no está construido, en este orden de dependencia:

| Tarea | Issue | Qué falta |
|---|---|---|
| T001 | [#430](https://github.com/vinculaterritorio/vt-plataforma/issues/430) | Organización territorial de desarrollo sobre la comuna 16101, sólo en el seed local. |
| T003 | [#432](https://github.com/vinculaterritorio/vt-plataforma/issues/432) | Las cinco columnas de la necesidad. |
| T004 | [#433](https://github.com/vinculaterritorio/vt-plataforma/issues/433) | El alta de una necesidad también para una organización territorial. |
| T005 | [#434](https://github.com/vinculaterritorio/vt-plataforma/issues/434) | Catálogo de seis sectores. |
| T006 | [#435](https://github.com/vinculaterritorio/vt-plataforma/issues/435) | Fila de mandato de UNACH. |
| T007–T017 | [#436](https://github.com/vinculaterritorio/vt-plataforma/issues/436)–[#446](https://github.com/vinculaterritorio/vt-plataforma/issues/446) | Permisos, formulario con sesión, cola y acto de validación. |
| T018–T026 | [#447](https://github.com/vinculaterritorio/vt-plataforma/issues/447)–[#455](https://github.com/vinculaterritorio/vt-plataforma/issues/455) | Archivo, informe y candidatas. |
| T027–T030 | [#456](https://github.com/vinculaterritorio/vt-plataforma/issues/456)–[#459](https://github.com/vinculaterritorio/vt-plataforma/issues/459) | Regresión de la observación, recorrido y puerta completa. |

Ninguna de esas migraciones posteriores está numerada en este documento. El número se toma al construir, mirando el más alto en `origin/main` y en la rama. La 0118 no se aplica en producción con este documento: hace falta la orden explícita, el ensayo sobre copia fiel y el runbook.

---

## 7. Límites

No se construye una segunda plataforma, una aplicación móvil ni un circuito paralelo de necesidades. No hay ranking de comunas. No se promete analítica distinta de la que los indicadores ya tienen. La evidencia adjunta no queda pública al ingresar. El mapa de calor por comuna y la detección de brechas multi-comuna que nombraba la propuesta quedan fuera de esta puerta.

---

## 8. Dónde está el detalle

| Pieza | Ruta |
|---|---|
| Pedido original | `gobernanza/propuestas/PROPUESTA_CANAL_TERRITORIAL_2026-10-19.md` |
| Esta especificación | `gobernanza/propuestas/ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md` |
| Relato en lenguaje llano, con el caso de Chillán | `specs/005-canal-territorial/en-palabras.md` |
| Comportamiento (qué y por qué) | `specs/005-canal-territorial/spec.md` |
| Cómo se construye | `specs/005-canal-territorial/plan.md` |
| Datos | `specs/005-canal-territorial/data-model.md` |
| Contratos | `specs/005-canal-territorial/contracts/` |
| Tareas | `specs/005-canal-territorial/tasks.md` |
| Constitución que gobierna el slice | `.specify/memory/constitution.md` |
