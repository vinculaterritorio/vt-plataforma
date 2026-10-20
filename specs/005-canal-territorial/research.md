# Research: Canal territorial de ingesta

**Date**: 2026-10-20 · Fase 0 del plan. Cada fila cierra un supuesto de la propuesta contra el código de `origin/main`.

## R1. El ciclo de la necesidad ya existe

**Decision**: el canal sólo crea `draft`. No hay máquina de estados nueva.

**Rationale**: la propuesta lo verificó el 19-10 (`need.service.ts`: alta, bloqueo si no es borrador, conversión). Sigue siendo el camino vigente.

**Alternatives considered**: plataforma nueva para comunidades. Descartada en la sección 1 de la propuesta.

## R2. El tipo «actor territorial» no cabe hoy

**Decision**: no se agrega el tipo hasta decidir FR-006.

**Rationale**: `vt_rol_que_corresponde_al_tipo` (migración 0085) sólo conoce `empresa → representante_empresarial`, `universidad → gestor_institucional`, `operador|estado → gestor_regional`. Un tipo fuera de ese mapa devuelve NULL y la membresía no se autoriza. El espejo está en `@vt/contracts`.

**Alternatives considered**: reutilizar `empresa` para la municipalidad. Mezcla quién registra una necesidad de empresa con quién trae un problema de comuna, y la regla de #333 existe para impedir ese cruce.

## R3. «La Seremi ya lee el territorio» está desactualizado

**Decision**: el canal no le da a `estado` un filtro por comuna.

**Rationale**: `condicionesDeListado` trata `organizationKind === "estado"` como quien observa y lanza error de validación si filtra por comuna o por territorio. El comentario del código dice que filtrar enseñaría la comuna sin mostrar la ficha. La observación territorial de cifras es otra puerta (`regional.analytics.view`, relación de observación), no «cualquier organismo del Estado».

**Alternatives considered**: dar por buena la tabla de la sección 3 de la propuesta. Contradice el código posterior a esa lectura.

## R4. La visibilidad no es un campo libre del formulario

**Decision**: el deseo del gestor se guarda aparte de la visibilidad que manda.

**Rationale**: la propuesta exige que quien valida decida, con defecto comuna/ecosistema. En capacidades la visibilidad es `institucional` o `ecosistema`. En la necesidad el código histórico habla de `private`, `ecosystem` y `public`. No hay un nivel «comuna» medido en este análisis. Elegir el valor por defecto es FR-007, no una constante nueva puesta por el agente.

**Alternatives considered**: mapear «comuna» a `ecosystem` sin preguntar. Publicaría más de lo que la frase «comuna» dice.

## R5. El archivo no tiene umbral

**Decision**: la deduplicación queda especificada como candidata a fusionar, sin número, hasta FR-008.

**Rationale**: «similitud de texto > umbral» no trae umbral, ni si se compara sólo con borradores o también con necesidades ya convertidas. Inventarlo cambia qué entra al piloto.

**Alternatives considered**: umbral fijo de demostración. Es un dato sintético de regla, y el repositorio no admite regla sin origen.

## R6. La asistencia no es paso obligatorio del alta

**Decision**: el borrador se guarda aunque la sugerencia no vuelva.

**Rationale**: el producto ya separa «sugerencia emitida» de «persona que decide», y una asistencia caída responde que no está disponible sin impedir guardar.

**Alternatives considered**: no guardar hasta que la asistencia clasifique. Deja la puerta cerrada el día que el proveedor no responde.
