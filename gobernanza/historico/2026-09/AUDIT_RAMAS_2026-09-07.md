# Auditoría de Ramas — 2026-09-07

**Objetivo:** Evaluar qué hay en otras ramas que suma sin romper la rama `main` actual.

---

## Resumen ejecutivo

| Rama | Estado | Contiene | ¿Mergear? |
|---|---|---|---|
| **agents/strict-execution-audit-process** | **1 commit adelante** | Tanda 2 UI + auditoría v2 | ⚠️ **VERIFICAR PRIMERO** (conflictos) |
| **fix/baseline-recuperar-merge-code05** | Atrás de main | N/A (ya integrado) | ✅ N/A |
| **dev** | Atrás de main | LEDGER histórico (L-001..L-067) | ✅ N/A |

---

## Rama 1: agents/strict-execution-audit-process

### Metadata

- **Commit:** 9e2815e (2026-09-06 23:46)
- **Autor:** Cristobal Herrera Jara
- **Divergencia:** 1 commit solo en agents, no en main
- **Línea de base:** main~20 (antes de tus 2 commits de hoy)

### Contenido (qué suma)

```
✅ Tanda 2 UI componentes (Combobox, Toast, Alert):
   - combobox.tsx, combobox.test.tsx
   - toast.module.css, alert.module.css
   - button improvements (estados/densidades)

✅ Migración 0011 de auditoría:
   - Nueva tabla: auth_event (sesión + login eventos)
   - Separate concerns: audit_event (negocio) vs auth_event (sesión)

✅ Mejoras a auditoría:
   - audit.controller.ts: documentación + métodos
   - audit.service.ts: registrarEventoSesion(), logica de contexto

✅ Auth improvements:
   - auth.controller.ts: integración con auth_event
   - _oidc.ts: PKCE + OIDC logic

✅ Services mejorados:
   - services/audit.ts, services/challenges.ts, services/needs.ts
   - Mejor manejo de eventos y contexto
```

### Riesgos identificados

| Riesgo | Severidad | Descripción | Mitigación |
|---|---|---|---|
| **Conflicto audit.service.ts** | 🔴 HIGH | `audit_event` vs `auth_event` split — cambio estructural | Resolver manualmente; decidir si separación suma |
| **Delete callback/route.ts** | 🔴 HIGH | Elimina ruta API OAuth2 — ¿consolidado en page? | Verificar que callbacks siguen funcionando |
| **Migración 0011 no en main** | 🟡 MEDIUM | Nueva tabla `auth_event` no existe en main | DDL + seed requerido; pruebas SQL |
| **Tanda 2 UI incompleta?** | 🟡 MEDIUM | Componentes modificados pero ¿NeuroNet integrada? | Revisar si cierra Tanda 1 → Tanda 2 |
| **Merge 1 semana atrás** | 🟡 MEDIUM | Commit es del 6 Sept, main actual es 7 Sept — potencial divergencia | Revisar cambios en main posteriores |

### Qué decide la integración

**SI mergeas agents:**
- ✅ Ganas Tanda 2 componentes UI (combobox, toast, alert)
- ✅ Ganas separación audit_event/auth_event (mejor arquitectura)
- ✅ Ganas mejoras en auth/session events
- ❌ Pierdes callback/route.ts (reemplazado por page, valida que callback siga funcionando)
- ❌ Necesitas resolver 1 conflicto manual en audit.service.ts

**SI NO mergeas:**
- ✅ Evitas conflictos + incertidumbre
- ✅ main está limpio, tests pasan (189/189)
- ❌ Pierdes Tanda 2 UI
- ❌ Auditoría sigue con `audit_event` monolítico

---

## Recomendación (sin resolver por mí)

### Opción A: **Mergear con validación** (recomendada si Tanda 2 suma)

```bash
# 1. Crear rama de prueba
git checkout -b feature/merge-agents-audit
git merge agents/strict-execution-audit-process

# 2. Resolver conflicto en audit.service.ts:
#    → Decidir: ¿separar auth_event de audit_event?
#    → Si SÍ: tomar rama agents (mejor separación)
#    → Si NO: tomar main (auditoría monolítica)

# 3. Validar:
pnpm typecheck          # Debe pasar tsc
pnpm test              # 189+ tests
pnpm boundaries        # Sin cruces
pnpm check:contrast    # WCAG AA

# 4. Verificar auth:
# - ¿OAuth2 callback funciona? (test E2E manual o Playwright)
# - ¿SessionStarted se registra?
# - ¿RLS en auth_event funciona?

# 5. Si todo ✅: git push origin feature/merge-agents-audit
```

**Esfuerzo:** ~2h (conflicto + validación + testing)

### Opción B: **Cherry-pick selectivo**

Si no quieres todo el commit, extrae solo:
- Tanda 2 componentes (copiar combobox, toast, alert desde agents)
- Déjalo para siguiente iteración (R-2b UI)

**Esfuerzo:** ~30m

### Opción C: **Ignorar agents**

Mantén main limpio. Tanda 2 lo haces en siguiente sprint (R-2b).

**Esfuerzo:** 0

---

## Las otras ramas (fix/*, dev)

### fix/baseline-recuperar-merge-code05

- ✅ Ya está en main (es ancestro de HEAD)
- ✅ No hay nuevos commits
- ✅ Nada que hacer

### dev

- ✅ Histórica (LEDGER L-001..L-067 de 2026-08-31)
- ✅ No hay nuevos commits
- ✅ No se sincroniza (divergencia intencional)

---

## Próximos pasos

**Decide cuál camino:**

1. **Opción A**: Yo valido el merge de agents + resuelvo conflictos (requiere tu OK después de test)
2. **Opción B**: Extraemos solo Tanda 2 componentes en una rama limpia
3. **Opción C**: Ignoramos agents, hacemos Tanda 2 después (R-2b en siguiente ciclo)

**Mi recomendación:** **Opción A** si la separación audit_event/auth_event suma para P-22 (auditoría compliance). Si no, **Opción C** (más seguro).

---

**Creado:** 2026-09-07  
**Awaiting:** tu decisión sobre agents/strict-execution-audit-process
