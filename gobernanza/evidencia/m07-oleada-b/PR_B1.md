# M07 Oleada B · B1 — oferta universitaria (carreras, cupos, oportunidades dirigidas)

**Rama:** `cursor/m07-oleada-b1-oferta-6511` → `main`  
**Tip:** ver SHA al pie tras gate  
**Comparación:** https://github.com/vinculaterritorio/vt-plataforma/compare/main...cursor/m07-oleada-b1-oferta-6511

## Orden de merge (obligatorio)

1. **PR #473 (Oleada A)** → `main` · **aún NO mergeado**
2. **`cursor/m07-d13-rls-participante`** (migración **0128**) → `main`
3. **Esta B1** → `main` (migraciones **0129–0130**)

B1 trae un merge *preventivo* de la rama de Oleada A (`cursor/m07-oleada-a-a6f0`) para anticipar conflictos de UI/API. **Eso no significa que #473 esté en `main`.** No mergear B1 hasta que #473 y D13 estén en `main`.

## Qué cierra

Universidad declara carreras y cupos (rango min–max); empresa dirige oportunidades a carreras con área de host; OpenAPI de `programs`/`supply`/áreas; UI en `/internships`. Migraciones **0129–0130**.

## Tabla de verificaciones

| Comando | Resultado | Evidencia |
|---|---|---|
| `pnpm docs:check` | `api_fuera_de_openapi=0` | `b1/DOCS_CHECK.txt` |
| `pnpm gate` | (rellenar) | `b1/GATE-tip.log` |

## Criterios de aceptación

| Criterio | Resultado |
|---|---|
| Universidad crea/edita/archiva carreras; empresa 403 | CUMPLE |
| Cupos en rango; ajenos ven rango publicado | CUMPLE |
| Empresa dirige a carreras; univ. filtra por `programId` | CUMPLE |
| OpenAPI rutas B1 | CUMPLE (`docs:check`) |
| FK / RLS FORCE 0129–0130 | CUMPLE |

## Rojos del gate vs main

(Rellenar tras corrida.)

## Notas

- **No merge / no despliegue / no producción** en este encargo.
