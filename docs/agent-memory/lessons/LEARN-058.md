---
id: LEARN-058
date: 2026-10-05
task: "Primera corrida limpia de pnpm e2e del 05-10-2026: tras cambiar de contexto seguía visible una necesidad de la organización anterior (#321)"
component: "apps/web/src/components/Shell.tsx, apps/web/src/contexts/SessionContext.tsx, ContextSwitcher"
type: LESSON
memory: falla
title: "No desmontar no es revalidar: al cambiar de contexto la vista conserva datos de la organización anterior si nada vuelve a pedir"
status: ACTIVE
confidence: HIGH
tags:
  - contexto
  - multi-tenant
  - revalidacion
  - regresion
  - foco
  - e2e
symptoms:
  - "tras cambiar de contexto por la barra, la lista sigue mostrando filas de la organización anterior"
  - "e2e/roles/gestor-institucional.spec.ts falla en «la frambuesa se va sin recargar»"
  - "la unitaria de cambio de contexto pasa y el e2e falla"
  - "tras elegir contexto el foco cae a body"
references:
  - "file:apps/web/src/components/Shell.tsx"
  - "file:apps/web/src/contexts/clave-de-contexto.ts"
  - "file:apps/web/src/__tests__/cambiar-contexto-revalida.test.tsx"
  - "file:apps/web/e2e/roles/gestor-institucional.spec.ts"
supersedes: []
relations:
  related_to:
    - LEARN-057
---

# No desmontar no es revalidar: al cambiar de contexto la vista conserva datos de la organización anterior si nada vuelve a pedir

## Observation

#311 cambió `if (loading) return …` por `if (loading && !session)` en 22
pantallas para que cambiar de contexto no vaciara la barra ni desmontara la
pantalla. La recarga de datos dependía, sin que nadie lo hubiera escrito, de
ese desmontaje: los efectos de carga no tenían el contexto entre sus
dependencias. Al dejar de desmontar, nada volvía a pedir.

## Evidence

- `pnpm e2e` sobre `13e46ea`: `gestor-institucional.spec.ts:177` en rojo; una
  necesidad en borrador de la universidad seguía visible bajo la Secretaría
  Técnica. No era una fuga del servidor: se cargó en el contexto anterior.
- La unitaria `cambiar-contexto-no-desmonta.test.tsx` afirmaba «no desmonta» y
  no afirmaba «vuelve a pedir»: 49 de 49 con el defecto dentro.
- Arreglo (`745627d`): el contenido del Shell lleva como `key` la membresía
  activa. Prueba nueva que descubre las pantallas leyendo el árbol: 34 de 39 en
  rojo antes, 30 de 30 pantallas cubiertas después.
- El arreglo destapó otro defecto: el foco caía a `body` tras elegir contexto
  (`9453b83`). jsdom no lo veía porque no hace inerte lo de detrás de un modal.

## Lesson

Cuando un comportamiento correcto es efecto secundario de otro (aquí, recargar
porque se desmonta), quitar el segundo se lleva el primero sin que ninguna
prueba lo note. La prueba del cambio medía lo que se quería conseguir y no lo
que no se debía perder. Y una lista de pantallas escrita a mano no protege a la
pantalla siguiente.

## Rule

Al cambiar cómo se monta o se desmonta una pantalla, la prueba afirma los dos
lados: lo que se conserva y lo que se vuelve a pedir. La revalidación tras un
cambio de contexto vive en un punto único (la `key` del contenido del Shell),
no en una dependencia por pantalla. El foco se mide en un navegador, no en
jsdom, cuando hay un modal de por medio.

## Confidence Justification

Alta: reproducido en navegador antes y después, con prueba por mutación.

## Invalidation Criteria

Si el contenido dejara de colgar del Shell (otro layout, rutas paralelas) la
`key` única dejaría de cubrirlas; la prueba que descubre las pantallas lo
pondría en rojo.
