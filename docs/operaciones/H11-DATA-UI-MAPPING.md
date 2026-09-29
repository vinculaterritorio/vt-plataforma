# H-11: Data UI y Base de Datos Vacía

**Issue:** #178 H-11 — El Data UI de Railway apunta a una base vacía  
**Contexto:** Railway proporciona un Data UI para consultas, pero está configurado para apuntar a la base `railway` que está vacía por defecto.

## El Problema

Cuando accedes a **Data UI en el panel de Railway** para consultar la base de datos:
- Se conecta automáticamente a la base `railway` (vacía)
- Verás: "You have no tables"
- La extensión `pg_stat_statements` no está disponible en esa base
- Esto **NO es un error**: es por diseño de Railway

## La Solución

### Opción 1: Usar Data UI contra la base correcta (Recomendado)

En Railway, cambia el destino del Data UI:

```
Railway Dashboard → vt-plataforma → Postgres → Data UI
  → Settings (rueda) → Database Selection
  → Cambia de "railway" a "vt"
```

Ahora Data UI mostrará las 69 tablas reales del producto.

### Opción 2: Consultar directamente vía SSH

Si prefieres no cambiar el Data UI:

```bash
# Conexión segura a la BD de producción
ssh vt-pg 'psql "${DATABASE_URL%/*}/vt" -c "SELECT schemaname, tablename FROM pg_tables WHERE schemaname = '\''public'\''"'
```

## Verificación

Después del cambio, en Data UI deberías ver:
- 69 tablas en `public` schema
- Tablas como `organization`, `need`, `challenge`, etc.
- RLS policies activas en cada tabla

> **No verificado en el panel** (29-09-2026): nadie ha comprobado que el Data UI
> tenga esa opción «Database Selection». Si no existe, usa la opción 2, que sí
> está medida (CLAUDE.md, «Tres trampas»).

## Notas Operacionales

- **Backup:** Siempre respalda desde `vt`, no desde `railway`
- **Migraciones:** Se aplican a `vt`, no a `railway`
- **Auditoría:** Los logs de cambios están en `vt.audit_event`
- **Logs del API:** el servicio enlazado al directorio es `Postgres`, no el API. `railway logs` sin `--service vinculaterritorio-api` lee los logs de la base, y parece que el API no registra nada.

## `pg_stat_statements`: se acepta su ausencia

**Decisión** (29-09-2026, supervisor, #178; el dueño puede revertirla): no se instala.

- El producto no la usa: `git grep pg_stat_statements -- apps packages db` → 0 usos.
- Sólo la pide la consola de métricas de Railway, que además mira la base `railway`, que está vacía.
- Instalarla es un cambio de configuración del servidor gestionado, no una migración del producto. No compensa por una consola que hoy no se usa.

Si algún día hace falta observar consultas lentas de `vt`, la vía es una migración `CREATE EXTENSION` con su prueba, más una decisión del dueño sobre el coste.

## H-12 · El salto API → PostgreSQL es privado (acreditado)

**Medido el 29-09-2026** con `railway variables --service vinculaterritorio-api`, leyendo **sólo** el host, sin credenciales:

```
DATABASE_URL host=postgres.railway.internal
PGSSLMODE=disable
```

- `*.railway.internal` es la red privada del proyecto en Railway: ese nombre sólo resuelve dentro del proyecto y no se enruta por internet. Por eso `PGSSLMODE=disable` no expone el tráfico a la red pública.
- **No medido:** si la red privada de Railway cifra el tráfico entre servicios. Si hiciera falta TLS de extremo a extremo (política o normativa), sube `PGSSLMODE` a `require` y compruébalo con `pnpm vigilar` tras desplegar.
- **Si `DATABASE_URL` deja de apuntar a `*.railway.internal`** (por ejemplo, al proxy público de Railway), `PGSSLMODE=disable` pasa a ser un defecto real: hay que subirlo a `require` antes de desplegar.

---

**Última actualización:** 2026-09-29 (#178: H-11 decisión, H-12 acreditado)  
**Estado:** ✅ H-09 (código y prueba), H-11 y H-12 documentados con evidencia
