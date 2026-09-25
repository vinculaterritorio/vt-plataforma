# VALIDACIÓN vs 7 Épicas — 2026-09-25

**Restricción:** NO implementar. Solo validar y reportar.  
**Estado:** 4 cambios sin commit en main. Requiere confirmación de issues #3, #6, #4, #5, #21, #99, #178.

---

## Cambios Sin Commit (git status)

| Archivo | Estado | Evidencia |
|---------|--------|-----------|
| `apps/api/src/capacidades-http.test.ts` | ✓ Correcto | #99: Test valida que `X-Total-Count` no se publica inter-org (`onlyMine=false` → null) |
| `apps/api/src/controllers/capabilities.controller.ts` | ✓ Correcto | #99: `total = onlyMine ? contar() : null`; header solo si `!== null` |
| `apps/api/src/modules/needs/need.service.ts` | ⚠️ ROTO | #???: Código remove `commune_cut` porque columna no existe; L-145 dice debe quedar en `territory` |
| `apps/web/src/app/(protected)/needs/new/page.tsx` | ? | TBD: Requiere lectura |

---

## Hallazgo Crítico

**L-145 vs Código Actual:**

```
L-145 Enmienda: "el nombre queda en territory; commune_cut sólo si CUT existe en comuna"

Código Actual:
  function territorioComoNombre(crudo) {
    return crudo ? crudo.trim() : null;
  }
  // Insert solo: territory
  // No menciona commune_cut en la lógica
```

**Problema:**
- L-145 ordena: `commune_cut` si CUT válido, SINO territorio
- Código: Elimina completamente `commune_cut`
- Resultado: **Inconsistencia entre LEDGER y código**

**Prueba del usuario:**
"Si el alta con territorio «San Carlos» falla" → dejar nombre en `territory` y `commune_cut` vacío, PARAR.

**Acción pendiente:** Confirmar si «San Carlos» hoy guarda o falla.

---

## Validación vs #99 (small-N)

**Código:**
```typescript
// capabilities.controller.ts:94-96
total: filtros.onlyMine
  ? await capabilityService.contarCapacidades(tx, ctx, filtros)
  : null,
```

**Test:**
```typescript
// capacidades-http.test.ts: línea ~460-465
const ecosistema = await pedir("/capabilities?limit=1", SID_UNACH);
expect(ecosistema.headers.get("X-Total-Count")).toBeNull(); // ✓

const res = await pedir("/capabilities?limit=1&onlyMine=true", SID_UNACH);
expect(Number.isFinite(Number(res.headers.get("X-Total-Count")))).toBe(true); // ✓
```

**Veredicto:** ✅ #99 implementado correctamente. No publica total entre instituciones.

---

## Validación vs #178 (Production Config)

**Basado en CLAUDE.md (líneas 173-200):**

| Hecho | Verificable | Código |
|-------|------------|--------|
| Railway: Data UI mira `railway` (vacía), producto en `vt` | ✓ CORRECTO | .env documentado como multi-database en CLAUDE.md:180-182 |
| PGSSLMODE=disable: config, no código | ? | Requiere lectura de .env.production |
| CSP/X-Frame-Options contradicción | ? | Requiere lectura de headers en middleware |

**Acción:** Confirmar .env.production y middleware headers.

---

## Épicas sin Acceso a GitHub

Para completar validación, confirmar cuerpo actual de:

1. **#3 R-CORE:** R-1, R-1b, R-2, R-3, R-4 — ¿cuáles marca como ✓?
2. **#6 CODE:** CODE-03, CODE-04 cifras reales (no "17" / "20")
3. **#4 T-TEST:** Qué pasos de `pnpm verify` mide
4. **#5 GD-DOCS:** GD-1a (RLS) vs GD-1b (BLOQUEADO)
5. **#21 C-05:** Qué bloquea merge a main
6. **#99:** P-16 fijó umbral? (código asume: null si inter-org)
7. **#178:** Los 3 hechos (Railway / TLS / CSP) están como comentarios

---

## Recomendación

**PARAR en L-145 + cambios sin commit:**

1. Verificar si «San Carlos» falla hoy → si sí, corregir `commune_cut` per L-145
2. Obtener cuerpo real de las 7 issues → completar validación
3. NO hacer push (24 commits ahead origin)
4. NO crear nuevas épicas (VT-01..16 no pertenecen al scope real)

---

**Documento:** Validación sin ejecutar.  
**Acción siguiente:** Confirmación del usuario sobre:
- ¿«San Carlos» guarda o falla?
- Contenido de las 7 issues en GitHub
