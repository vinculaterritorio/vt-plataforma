# Research: Canal territorial de ingesta

**Date**: 2026-10-20 · Fase 0 de `/speckit-plan`. Cada decisión cierra un supuesto de la propuesta contra el código de este árbol y contra las tres aclaraciones humanas (Q1=A, Q2=A, Q3=A).

## R1. El ciclo de la necesidad ya existe

**Decision**: el canal sólo crea `draft`. No hay máquina de estados nueva; el formulario y el archivo son dos maneras nuevas de nacer del mismo registro.

**Rationale**: la propuesta lo verificó el 19-10 (`apps/api/src/modules/needs/need.service.ts:318`: estados `draft → structured → converted → archived`; bloqueo de edición fuera de borrador en `:680` (`NO_ES_BORRADOR`); conversión a desafío en `:802-814`). Sigue siendo el camino vigente.

**Alternatives considered**: plataforma nueva para comunidades. Descartada en la sección 1 de la propuesta y por FR-004 de la spec.

## R2. El tipo «territorial» se ata al rol existente `gestor_regional`

**Decision**: se añade el valor `territorial` al tipo de organización y se ata a `gestor_regional` en la misma regla de la 0085 (función `vt_rol_que_corresponde_al_tipo` y su espejo en `@vt/contracts`). El catálogo de roles sigue en tres.

**Rationale**: Q1=A exige que el gestor entre con una cuenta ya vinculada a su organización territorial; sin un rol atado al tipo nuevo no puede existir esa membresía (la 0085 rechaza con NULL un tipo fuera del mapa). La propuesta lo llama "actor territorial"; el nombre del valor queda `territorial`. `gestor_regional` es hoy el rol de `operador` y `estado`; es el gestor de territorio del catálogo, y compartirlo entre tipos es exactamente el patrón que ya usa la regla.

**Alternatives considered**: crear un rol nuevo `gestor_comunal`. Rechazada: ensancha el catálogo de roles antes de que el piloto valide el canal, y la regla rol↔tipo (0085) obliga a tocar función, disparador, espejo en contratos y políticas. Si el piloto muestra que hace falta distinguir, el cambio posterior vive en el mismo punto único.

## R3. La Seremi no filtra por comuna y este canal no se lo da

**Decision**: el canal no agrega al organismo `estado` ningún filtro por comuna ni le muestra el contacto del gestor.

**Rationale**: `condicionesDeListado` trata `organizationKind === "estado"` como quien observa y lanza error de validación si filtra por comuna o por territorio (`need.service.ts:403-407`): filtrar enseñaría la comuna sin mostrar la ficha. La propuesta decía "la Seremi ya lee el territorio"; eso quedó desactualizado el mismo diseño que cerró la observación. FR-011 lo confirma: quien observa no crea, no valida y no lee lo cerrado.

**Alternatives considered**: dar por buena la tabla de la sección 3 de la propuesta y abrir el filtro. Contradice el código posterior a esa lectura y convierte el listado en oráculo; prohibido por la instrucción de esta corrida.

## R4. Visibilidad: el deseo del gestor no es la visibilidad vigente

**Decision**: el formulario guarda el deseo de visibilidad como dato aparte (`desired_visibility`, anulable); la visibilidad efectiva la fija quien valida, con defecto el valor de ecosistema que ya existe; `public` sólo si UNACH-VCM lo decide. Nada se publica al guardar (Guardar ≠ publicar).

**Rationale**: Q2=A fija que en el piloto valida sólo UNACH-VCM y que la visibilidad por defecto es la de ecosistema existente. En el código de la necesidad los valores históricos de visibilidad son `private`, `ecosystem` y `public`; la propuesta pedía "comuna/ecosistema" y no existe un nivel «comuna» medido en el código. Usar el valor de ecosistema existente evita inventar un nivel nuevo de visibilidad. La admisión de un borrador del canal (admitir / pedir antecedentes / archivar + fijar visibilidad) se resuelve con la política centralizada de admisibilidad (`apps/api/src/common/quien-decide-admisibilidad.ts`), extendida para que en el piloto el mandato lo tenga la organización UNACH-VCM.

**Alternatives considered**: mapear «comuna» a `ecosystem` sin preguntar (publicaría más de lo que la palabra «comuna» dice) o crear un nivel `comuna` nuevo (nivel de visibilidad nuevo sin dueño en el código; viola el principio de simplicidad del plan).

## R5. Deduplicación del archivo sin umbral numérico

**Decision**: una fila cuya comuna y sector coinciden con los de un borrador ya existente queda como candidata a fusionar, sin umbral de texto; una persona decide y no se crea el segundo borrador. La carga informa cuántas filas entraron, cuántas se rechazaron y cuántas quedaron candidatas.

**Rationale**: Q3=A trajo la regla exacta: no hay umbral numérico de parecido; misma comuna + mismo sector = candidata; decide una persona. Inventar un número sería un dato sintético de regla, y el repositorio no admite regla sin origen.

**Alternatives considered**: umbral fijo de demostración. Es un dato sintético de regla y cambia qué entra al piloto según el número que se le ocurra al agente.

## R6. La asistencia no es paso obligatorio del alta

**Decision**: el borrador se guarda aunque la sugerencia de estructura no vuelva; la asistencia caída responde indisponible sin impedir guardar.

**Rationale**: el producto ya separa «sugerencia emitida» de «persona que decide» (`apps/api/src/modules/ai/sugerencias.repo.ts`), y la spec asume que la estructuración con asistencia ya existe y sigue siendo optativa.

**Alternatives considered**: no guardar hasta que la asistencia clasifique. Deja la puerta cerrada el día que el proveedor no responde.

## R7. El alta de la organización y la cuenta es previa al canal

**Decision**: el canal no crea organizaciones ni cuentas. El gestor entra con una cuenta ya vinculada a su organización territorial; el alta de esa organización y su membresía las da la administración de la plataforma antes de abrir el canal a esa comuna.

**Rationale**: Q1=A lo fija: no hay formulario anónimo ni alta de organización desde el navegador. Además el 07-10 el dueño ordenó que ningún rol de organización se auto-administre y que dar de alta organizaciones es de la administración de la plataforma. El formulario es una pantalla con sesión y el `organizationId` lo pone la sesión, no el cliente (constitución, principio III; ADR-026).

**Alternatives considered**: alta express de organización desde el formulario (crearía organizaciones y membresías sin control, contradice la orden del 07-10 y abre abuso) o buzón anónimo (otro corte de amenaza de seguridad; Q1=A lo descarta).
