---
id: LEARN-049
date: 2026-09-29
task: "Reconciliar el tablero (#242): gh project view fallaba y se declaró NO MEDIDO"
component: "gh CLI, GitHub Project nº 1 de vinculaterritorio, .env raíz"
type: RULE
memory: procedimental
title: "GitHub se opera con GITHUB_TOKEN_CLASIC del .env raíz, nunca con la cuenta activa de gh"
status: ACTIVE
confidence: HIGH
tags:
  - github
  - gh
  - credenciales
  - tablero
  - regla-del-dueno
symptoms:
  - "Could not resolve to a ProjectV2 with the number 1"
  - "gh api user devuelve cherrera0001 u otra cuenta que no es vinculaterritorio"
  - "gh project list sale vacío"
  - "el tablero queda NO MEDIDO por falta de acceso"
  - "comentarios o cierres de issues firmados por la cuenta equivocada"
aliases:
  - "GH_TOKEN"
  - "token clásico con scope project"
references:
  - "L-130 LEDGER (token clásico con project)"
  - "L-149 LEDGER (Project personal creado bajo la identidad equivocada)"
  - "file:gobernanza/SESSION_STATE.json"
  - "file:gobernanza/PROMPT_CIERRE_V1.0_GITHUB.md"
supersedes: []
relations:
  related_to:
    - LEARN-046
    - LEARN-006
---

# GitHub se opera con GITHUB_TOKEN_CLASIC del .env raíz, nunca con la cuenta activa de gh

## Observation

El 29-09-2026 el supervisor declaró «tablero NO MEDIDO» porque
`gh project view 1 --owner vinculaterritorio` respondía «Could not resolve to a
ProjectV2». La cuenta activa de `gh` era `cherrera0001`, que no ve ese Project. Con
esa misma cuenta se comentaron y cerraron una veintena de issues.

La regla estaba escrita en tres sitios y no se consultó ninguno:

- `SESSION_STATE.destino_github.credencial`: «GITHUB_TOKEN_CLASIC del único .env raíz».
- L-130: token clásico con el scope `project`.
- El prompt de cierre: comprobar la identidad antes de escribir.

El dueño lo tuvo que recordar: «es una regla de oro, GITHUB_TOKEN_CLASIC: ahí está
el token, no en otro lado». Es un «no busqué» presentado como «no se puede medir»
(LEARN-046).

## Evidence

- validation: con el token del `.env` como `GH_TOKEN`, sin imprimirlo:
  - `gh api user --jq .login` → `vinculaterritorio`.
  - `gh project view 1 --owner vinculaterritorio` → «VinculaTerritorio Plataforma Backlog (2026-09-07)», 232 ítems, id `PVT_kwHOEwV7jM4Biv8r`.
- validation: sin `GH_TOKEN`, la cuenta activa es `cherrera0001` y el mismo Project no resuelve.

## Lesson

Una credencial ya decidida por el dueño es una regla, no un recurso a descubrir.
Si falta acceso, lo primero es buscar en la memoria cómo se accede, y sólo
después concluir que no se puede. Además, la cuenta activa de `gh` es un estado
del equipo que cualquier sesión puede cambiar: no identifica a nadie.

## Rule

Toda orden `gh` sobre `vinculaterritorio/vt-plataforma` o su Project va con:

```bash
export GH_TOKEN="$(grep -m1 '^GITHUB_TOKEN_CLASIC=' .env | cut -d= -f2- | tr -d '\r"')"
gh api user --jq .login   # debe decir vinculaterritorio; si no, PARAR
```

- Nunca imprimir, copiar ni registrar el valor del token.
- No usar `gh auth switch` ni la cuenta activa: `GH_TOKEN` manda sobre ella en cada orden.
- Si con `GH_TOKEN` sigue sin haber acceso, entonces sí es NO MEDIDO, con el error exacto y sin el token.

## Confidence Justification

HIGH. Se midió antes y después con la misma orden, y la regla viene del dueño y
está escrita en SESSION_STATE y L-130.

## Invalidation Criteria

El dueño cambia la credencial o su nombre en `.env`. Entonces se actualiza esta lección, no se borra.
