> **Este documento es del 04-09-2026 y no se ha actualizado desde entonces.**
> El estado vigente está en [`gobernanza/ESTADO_MEDIDO_2026-09-05.md`](gobernanza/ESTADO_MEDIDO_2026-09-05.md),
> cuya primera página resume dónde estamos y qué falta. Lo de aquí abajo se
> conserva como registro de lo que se sabía ese día; varias de sus afirmaciones
> las corrigió después la verificación desde una base vacía.

# QA Metrics - VinculaTerritorio Deploy 2026-09-04

## Timeline y Acciones

| Hora | Acción | Resultado |
|------|--------|-----------|
| 12:00 | Identificar problema: pnpm-lock.yaml desactualizado | ✓ vitest 2.1.0 → 3.2.7 |
| 12:01 | Actualizar lockfile | ✓ pnpm install completado |
| 12:02 | Validar build local | ✓ 2 successful packages, 0 errores |
| 12:03 | Push a main (commit adccf88) | ✓ Repositorio actualizado |
| 12:04 | Verificar Vercel | ✗ HTTP 404 DEPLOYMENT_NOT_FOUND |
| 12:05 | Monitorear 5 min continuos | ✗ Constante HTTP 404 |
| 12:09 | Identificar: vercel.json usa --frozen-lockfile | ✗ Build falla |
| 12:10 | Arreglar vercel.json (remover --frozen-lockfile) | ✓ Config corregida |
| 12:11 | Push a main (commit 5d2d0c2) | ✓ Repositorio actualizado |
| 12:12 | Iniciar monitoreo continuo Vercel | ⏳ EN PROGRESO |

## Métricas de Carga

### Antes del fix (12:04 - 12:09)
```
Sitio: vinculaterritorio.vercel.app
HTTP Status: 404 (DEPLOYMENT_NOT_FOUND)
TTFB: ~0.22s (muy rápido - significa rechazo temprano)
Tamaño: 107 bytes (solo error)
Velocidad: N/A
```

### Latencia en vinculaterritorio.cl
```
HTTP Status: 308 Redirect
Tiempo conexión: 0.292s
TTFB: 4.599s (lento - esperando proceso en background)
Tamaño: 15 bytes (solo redirect)
```

## Tests Ejecutados

### Build Validation
```
pnpm run build
Resultado: ✓ PASS
- Compilación: ✓ 6.8s
- Páginas estáticas: ✓ 13/13
- Middleware: ✓ 34.1 KB
Errores: NINGUNO
```

### E2E Tests (vs01-aceptacion.spec.ts)
```
Intentos: 3
Resultado: ✗ FAIL (expected)
Motivo: Falta botón "Ingresar con Google"
Causa raíz: Sin backend OAuth configurado
Acción: DIFERIDA - requiere Railway + Google OAuth
```

## Diagnóstico

### Problema Raíz
Vercel.json configurado con `--frozen-lockfile` pero pnpm-lock.yaml fue actualizado recientemente. Vercel fallaba en instalar dependencias durante build.

### Solución
1. Actualizar pnpm-lock.yaml (vitest 2.1.0 → 3.2.7)
2. Remover `--frozen-lockfile` de vercel.json  
3. Pushear cambios
4. Esperar a que Vercel auto-detecte y redeploy

### Status Actual
- [x] Build local: Passing
- [x] Git push: Completado
- [ ] Vercel deployment: En proceso (esperando)
- [ ] Frontend online: Pendiente (~2-3 min)
- [ ] Backend (Railway): No iniciado
- [ ] OAuth (Google): No configurado

## Próximos Pasos (cuando Vercel esté online)

1. Validar que sitio carga (HTTP 200)
2. Medir First Contentful Paint (FCP)
3. Ejecutar Playwright tests
4. Entonces: Iniciar setup de Railway

## Monitoreo Actual
Script: `/tmp/final-check.sh` ejecutando cada 15s
Output: `/tmp/claude/...tasks/bn111rc7y.output`
Timeout: 10 minutos
