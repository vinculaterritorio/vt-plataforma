# M07 Oleada B · B1 — oferta universitaria (carreras, cupos, oportunidades dirigidas)

**Rama:** `cursor/m07-oleada-b1-oferta-6511` → `main`  
**Tip:** `ffd7cfd6` (gate medido en `1de01220`; este tip sólo añade evidencia)  
**Comparación:** https://github.com/vinculaterritorio/vt-plataforma/compare/main...cursor/m07-oleada-b1-oferta-6511

## Orden de merge (obligatorio)

1. **PR #473 (Oleada A)** → `main` · **aún NO mergeado**
2. **`cursor/m07-d13-rls-participante`** (migración **0128**) → `main`
3. **Esta B1** → `main` (migraciones **0129–0130**)

B1 incluye un merge *preventivo* de la rama `cursor/m07-oleada-a-a6f0` para anticipar conflictos. **Eso no implica que #473 esté en `main`.** No mergear B1 antes de #473 + D13.

## Tabla de verificaciones

| Comando | Resultado | Evidencia |
|---|---|---|
| `pnpm docs:check` | REVIEWABLE · **api_fuera_de_openapi=0** · Fallos duros 0 | `b1/DOCS_CHECK.txt` |
| `pnpm gate` (`TABLAS_ESPERADAS=83`) | **EXIT 1** · 1 rojo · 116 migs · 83 tablas · 58 SQL · web 160/2604 · API 220/3279 | `b1/GATE-tip.log` |

## Rojos del gate

| Rojo | Causa | ¿En main? |
|---|---|---|
| `autor que despliega` | 4 commits `cursoragent@cursor.com` de la rama Oleada A (#473) | **No** (`origin/main` EXIT 0). **Sí** en `origin/cursor/m07-oleada-a-a6f0` (EXIT 1, mismos 4). `contraste-main/` |

## Notas

- No merge / no despliegue / no producción desde este agente.
