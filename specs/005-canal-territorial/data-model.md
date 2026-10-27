# Data Model: Canal territorial de ingesta

**Date**: 2026-10-20 · Fase 1 de `/speckit-plan`. Autoridad: el DDL (`db/migrations/`); los tipos de `@vt/contracts` son espejo verificado por pruebas, no al revés.

## Cambios sobre entidades existentes

### organization

- **`kind`**: se añade el valor `'territorial'` al CHECK `organization_kind_check` (nacido en 0010). Valores resultantes: `empresa`, `universidad`, `operador`, `estado`, `territorial`.
- **`comuna_cut`** (ya existe, 0057/0115): es la clave de resolución de la carga por archivo — una organización territorial se identifica por `(kind = 'territorial', comuna_cut = <CUT de la fila>)`. El alta de estas organizaciones la hace la administración de la plataforma por los caminos que ya existen (0113); el canal nunca crea organizaciones (FR-006, Q1=A; research R7).
- Disparadores existentes que la tocan y siguen valiendo: `organization_tipo_no_cambia_con_historia` (0085) y `organization_tipo_no_cambia_si_observa` (0112).

### membership

Sin cambios de estructura. La membresía del gestor en su organización territorial usa el rol existente `gestor_regional`, que la función `vt_rol_que_corresponde_al_tipo` (0085) devuelve a partir de la extensión de abajo. Catálogo de roles: sigue en tres.

### need

Columnas nuevas (todas aplican a nacimientos del canal; las existentes quedan con su valor por defecto):

| Columna | Tipo | Regla | Por qué |
|---|---|---|---|
| `origin` | `text NOT NULL DEFAULT 'plataforma'` | `CHECK (origin IN ('plataforma','canal_formulario','canal_archivo'))` | De dónde nace el borrador (FR-004: no hay segundo circuito, pero sí trazabilidad del canal; SC-002 lo usa para medir) |
| `desired_visibility` | `text NULL` | `CHECK (desired_visibility IS NULL OR desired_visibility IN ('private','ecosystem','public'))` | El deseo del gestor (FR-003). Nunca gobierna; la visibilidad efectiva es `visibility`, que sigue siendo `private` al nacer |
| `sector_code` | `text NULL REFERENCES need_sector(code)` | catálogo; nulo en necesidades de plataforma existentes | Sector del problema (FR-001); obligatorio en el formulario del canal y en filas del archivo; clave de la deduplicación (Q3=A) |
| `contact_email` | `text NULL` | formato de correo, validado en servicio | Contacto de la organización que deja el gestor (FR-001); PII mínima: jamás en logs ni en `audit_event.detail`, y la ficha del observador no lo lleva |
| `estimated_beneficiaries` | `integer NULL` | `CHECK (estimated_beneficiaries IS NULL OR estimated_beneficiaries >= 0)`; ausencia = NULL, nunca 0 | Estimación de afectados (FR-012: no se publica como cero; los agregados existentes aplican small-N k=5) |
| `area_kind` | `text NULL` | `CHECK (area_kind IS NULL OR area_kind IN ('urbana','rural','area_indigena'))` | Ámbito del lugar, no de una persona (FR-015) |
| `locality_label` | `text NULL` | texto libre; el autocompletado contra catálogo queda fuera de esta enmienda | Localidad, sector o barrio (FR-015) |
| `geo_lat` / `geo_lng` | `numeric NULL` | ambos nulos o ambos presentes; rango geográfico válido | Punto del lugar. Aviso en el formulario: no registrar personas (FR-015) |
| `beneficiary_kind` | `text NULL` | `CHECK (beneficiary_kind IS NULL OR beneficiary_kind IN ('personas','familias','organizaciones','territorio'))`; obligatorio en el canal | Eje social o productivo (FR-016). Nulo sólo en necesidades de plataforma ya existentes |
| `urgency` | `text NULL` | `CHECK (urgency IS NULL OR urgency IN ('baja','media','alta'))`; obligatorio en el canal | Priorización (FR-016) |
| `collection_program` | `text NULL` | `CHECK` contra `diagnostico_21_comunas`, `levantamiento_propio`, `otra` | Instancia del levantamiento (FR-016). No autoriza a la Seremi a ingresar |
| `context_note` | `text NULL` | texto | Desde cuándo existe y qué se ha intentado (FR-016) |
| `counterpart_offer` | `text NULL` | texto | Qué puede aportar la comuna (FR-016) |
| `form_version` | `text NULL` | obligatorio cuando `origin` es del canal; valor de esta enmienda `2026-10-20.1` | Instrumento con el que se capturó (FR-018). El instante es el de creación de la necesidad |
| `consent_at` | `timestamptz NULL` | obligatorio cuando `origin` es del canal | Declaración FR-020. El texto vigente es el de `form_version`, no una copia por fila |

Disciplina obligatoria al migrar `need` (precedentes 0104/0105/0106): los grants sobre `need` son columnares — la migración concede INSERT/UPDATE sólo sobre las columnas nuevas a `vt_app_runtime`; `need` vuelve a quedar con RLS habilitada y forzada al terminar (`NO FORCE` mientras se trabaja, `FORCE` al cerrar, en la misma transacción).

### La regla rol↔tipo y el disparador del alta (extensión de la 0085)

- `vt_rol_que_corresponde_al_tipo` gana la fila `WHEN 'territorial' THEN 'gestor_regional'` (`CREATE OR REPLACE`). Su postcondición comprueba las cinco filas.
- El disparador `need_la_registra_una_empresa` (0085) exige hoy `kind = 'empresa'`; se sustituye por una función que admite el alta cuando el dueño es `empresa` **o** `territorial` (disparador renombrado, el viejo se retira con `DROP TRIGGER IF EXISTS`). Mensaje de rechazo actualizado («una empresa o una organización territorial»). Es la segunda barrera de `need.create` (ADR-042): vale igual para membresías antiguas que no encajan, porque mira a la organización, no a la membresía.
- Espejo en `@vt/contracts` (`tipo-de-organizacion.ts`): `TIPOS_DE_ORGANIZACION` + `'territorial'`, `ROL_POR_TIPO_DE_ORGANIZACION` + fila, `TIPO_DE_ORGANIZACION_EN_FRASE` + frase («una organización territorial»). La prueba E1 de `rol-y-tipo-de-organizacion-http.test.ts` compara tipo por tipo; si espejo y base divergen, la prueba se pone en rojo.

## Entidades nuevas

### need_sector — catálogo de sectores del problema

```text
code   text PRIMARY KEY          -- 'salud' | 'educacion' | 'vivienda' | 'medioambiente' | 'personas_mayores' | 'juventud' (lista semilla de la propuesta §5.1; crecer es dato, no migración de CHECK)
name   text NOT NULL             -- nombre visible
```

RLS: lectura para cualquier sesión; escritura sólo plataforma (mismo patrón que el catálogo CUT de 0057). Seed en la migración con los seis valores de la propuesta; ampliarlo es una decisión de producto, no de esta spec.

### canal_validador — mandato de validación del piloto

```text
organization_id  uuid PRIMARY KEY REFERENCES organization(id)
desde            timestamptz NOT NULL DEFAULT now()
vigente          boolean NOT NULL DEFAULT true
```

Quien valida los borradores del canal (FR-007) es la organización con mandato vigente; en el piloto, una sola fila: Universidad Adventista de Chile (seed-dev). Política RLS: lectura con sesión; escritura sólo plataforma. Cambiar el validador del piloto es cambiar una fila, no el código (constitución III; research R4).

### canal_contacto — nombre y cargo, fuera de la necesidad

```text
id            uuid PRIMARY KEY DEFAULT gen_random_uuid()
need_id       uuid NOT NULL UNIQUE REFERENCES need(id)
full_name     text NULL
role_title    text NULL
created_at    timestamptz NOT NULL DEFAULT now()
```

Sólo existe si la persona escribió nombre o cargo (FR-019). No es columna de `need`. Quien observa no la lee. No entra en `audit_event.detail` ni en logs. El correo de la organización sigue en `need.contact_email` y es el identificador del registro. El plazo de doce meses para revisar esta fila es una propuesta: no hay borrado automático hasta que el protocolo de piloto lo confirme.

### need_tag — etiqueta de segundo nivel, pendiente de quien valida

```text
id          uuid PRIMARY KEY DEFAULT gen_random_uuid()
need_id     uuid NOT NULL REFERENCES need(id)
label       text NOT NULL
status      text NOT NULL DEFAULT 'pendiente'
            CHECK (status IN ('pendiente','confirmada','descartada'))
```

La asistencia puede proponerlas (FR-017). Vigente para segmentar es sólo `confirmada`. Confirmar o descartar lo hace quien valida.

### canal_carga — lote del archivo

```text
id                 uuid PRIMARY KEY DEFAULT gen_random_uuid()
validador_org_id   uuid NOT NULL REFERENCES organization(id)   -- organización que sube (la del mandato)
subida_por         uuid NOT NULL REFERENCES vt_identity(id)
ensayo             boolean NOT NULL DEFAULT true               -- como la ingesta de organizaciones: ensayo por defecto, ?aplicar=1 escribe
created_at         timestamptz NOT NULL DEFAULT now()
```

### canal_carga_fila — resultado fila a fila

```text
id            uuid PRIMARY KEY DEFAULT gen_random_uuid()
carga_id      uuid NOT NULL REFERENCES canal_carga(id)
numero_fila   integer NOT NULL
columnas      jsonb NOT NULL              -- la fila cruda parseada (columnas del formulario); PII bajo RLS
resultado     text NOT NULL CHECK (resultado IN ('creada','rechazada','candidata'))
motivo        text                        -- por qué se rechazó (falta comuna/texto/correo, comuna no en catálogo, sector desconocido, sin organización territorial para la comuna…), o de qué fila del archivo es repetida (#470)
need_id       uuid REFERENCES need(id)               -- borrador creado
candidata_de  uuid REFERENCES need(id)               -- borrador con el que choca (misma comuna + mismo sector): el que ya existía o el que creó una fila anterior del archivo; NULL en ensayo si es de una fila del archivo (#470)
resolucion    text NOT NULL DEFAULT 'pendiente'
              CHECK (resolucion IN ('pendiente','fusionada','descartada'))
resuelta_por  uuid REFERENCES vt_identity(id)
resuelta_en   timestamptz
```

RLS en ambas: dueño el inquilino de la organización validadora (más plataforma), igual que el resto del dominio. Con `resultado` + `resolucion` se computa el informe que SC-004 exige: `creadas + rechazadas + candidatas = filas del archivo`. La columna nace `'pendiente'` en **todas** las filas; el informe sólo la devuelve de las candidatas de un lote aplicado, que son las únicas que se resuelven, y en las demás dice `null` (#470).

## Transiciones de estado de need (lo que este canal añade)

Hoy ningún módulo asigna `structured` ni `archived` (verificado 20-10). Este canal implementa, acotado a necesidades con `origin IN ('canal_formulario','canal_archivo')` y a quien tiene el mandato (`canal_validador`):

| Acto de quien valida | Transición | Efecto |
|---|---|---|
| Admitir | `draft → structured` | `visibility` queda en lo decidido: defecto `ecosystem`; `public` sólo si se fija explícitamente (Q2=A). El deseo del gestor (`desired_visibility`) queda como nota, no gobierna |
| Pedir antecedentes | (sin transición) | constancia en `audit_event` (`event_type` propio, sin PII); el borrador sigue `draft` |
| Archivar | `draft → archived` | sale de la cola de validación; no se borra nada |
| Convertir (camino ya existente) | `structured → converted` | `convertirEnDesafio` existente; para necesidades del canal la permite también la organización con mandato — el gestor territorial jamás (FR-005) |

Una necesidad `structured` o `archived` del canal no vuelve a `draft`: no hay transición de retorno.

## Invariantes que el modelo mantiene

- `need.organization_id` siempre lo fija el servidor (contexto de sesión o resolución por comuna en la carga); ninguna columna nueva lo contradice.
- El observador (`estado`) no recibe `contact_email` ni `desired_visibility` en su ficha mínima; no hay filtro por comuna para él (FR-011; 0112).
- Cero filas corregidas retroativamente: la extensión del disparador no toca necesidades anteriores; las de plataforma siguen naciendo igual.
