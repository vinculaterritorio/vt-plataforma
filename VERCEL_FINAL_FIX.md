# Vercel - Fix Final (3 minutos en dashboard)

El código está 100% listo. El problema es configuración en Vercel.

## Estado Actual

- Código: ✓ Compilado exitosamente en main
- Proyecto Vercel: ✓ Creado ("web")
- Root Directory: ✗ Configurado a "apps/web" (incorrecto - debe ser "/")

## Fix (Dashboard - 3 minutos)

1. Ve a: https://vercel.com/cherrera0001s-projects/web/settings

2. Busca "Root Directory" sección

3. Cambia de:
   ```
   apps/web
   ```
   a:
   ```
   vinculaterritorio-repo/apps/web
   ```

4. Click "Save"

5. Vercel auto-redeploy (2-3 min)

## Validar

```bash
# En terminal:
curl https://web-cherrera0001s-projects.vercel.app

# Debe retornar HTML Next.js (200 OK)
```

## Dominio (después)

Vercel debería automáticamente conectar vinculaterritorio.cl al proyecto "web" una vez que compile exitosamente.

Si no:
1. Settings → Domains
2. Click "Add Domain"
3. Ingresa: vinculaterritorio.cl
4. Sigue instrucciones para DNS

## Commit Log

Todos los cambios ya están en main:
- 9673713: fix: vercel.json - especificar root directory
- 7c6f57c: fix: vercel.json - usar rutas relativas para build
- Más anteriores: arreglando pnpm-lock.yaml, vitest, etc.

El sitio estará online en < 5 minutos desde que hagas el fix en Vercel.
