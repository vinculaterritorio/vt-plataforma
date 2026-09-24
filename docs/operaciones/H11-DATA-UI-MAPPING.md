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

## Notas Operacionales

- **Backup:** Siempre respalda desde `vt`, no desde `railway`
- **Migraciones:** Se aplican a `vt`, no a `railway`
- **Auditoría:** Los logs de cambios están en `vt.audit_event`

---

**Última actualización:** 2026-09-24 (L-136)  
**Estado:** ✅ Documentado para #178 H-11
