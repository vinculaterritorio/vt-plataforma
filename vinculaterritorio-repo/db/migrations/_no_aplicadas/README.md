# Migraciones históricas excluidas del runner canónico

`0004_bff_session_google.sql` y `0005_role_grant_ambitos.sql` conservan sus nombres históricos. `dev` no las contiene; `main` incorporó ambos linajes. No se renumeran ni se eliminan objetos existentes.

La inspección local de `vt_dev` del 2026-09-05 encontró `vt_session`, `auth_transaction`, `auth_event`, `identity_link_request` y `role_grant`, además de `session`. Por tanto, estos objetos sí existen localmente. No hay recibos públicos de migraciones que permitan certificar cuándo o con qué archivo se crearon. El estado de producción no fue consultado.

El contrato activo usa exclusivamente `session` (`0008_session_store.sql`) mediante `@vt/auth` y la cookie `vt_sid`. Las tablas del otro linaje se preservan sin lectura/escritura por la cadena activa. Adoptar sus capacidades requiere una migración nueva forward-only y su implementación completa; no reactivar estos archivos por orden alfabético.

`db/migrate.sh` aplica únicamente migraciones numeradas del directorio padre, guarda nombre/hash en la misma transacción y rechaza cambios a archivos ya registrados. Una base existente sin recibos requiere un baseline auditado: no se presume historial por existencia de tablas. `0008` documenta que antes se ejecutó como `0006_session_store`; ese alias histórico debe conservarse en la auditoría, nunca renombrarse en producción.