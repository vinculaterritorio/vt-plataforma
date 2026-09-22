# 📚 Arquitectura de Datos y Autorización — VinculaTerritorio VS-01

**Índice Central de Documentación**  
Última actualización: 2026-09-22  
Estado: ✅ 5 sistemas funcionales | 🔴 5 conflictos documentados | ⚠️ 2 decisiones bloqueadas

---

## 🎯 Por Dónde Empezar

**Nuevo en la arquitectura de VT?** Lee en este orden:

1. **[[architecture/MATRIZ_ROLES_PERMISOS_VS01|Matriz de Roles y Permisos]]** — Qué puede hacer cada rol, tabla de autorización por recurso
2. **[[diagrams/diagrama_mer_vs01.drawio|Diagrama MER]]** — Entidades, relaciones, tipos de datos
3. **[[diagrams/diagrama_roles_permisos_vs01.drawio|Matriz Visual (Draw.io)]]** — Diagrama interactivo de permisos
4. **[[diagrams/diagrama_flujo_autorizacion_vs01.drawio|Flujo de Autorización]]** — 4 escenarios: no autenticado, rol inválido, multi-contexto, revocado
5. **[[architecture/DIAGNOSTICO_ROLES_PERMISOS|Diagnóstico de Conflictos]]** — 5 problemas activos, impacto, prioridad

---

## 📊 Tabla de Navegación

| Tipo | Archivo | Descripción | Estado |
|---|---|---|---|
| **📋 Matriz** | [[architecture/MATRIZ_ROLES_PERMISOS_VS01\|Roles y Permisos]] | 4 roles, 5 acciones, permisos por recurso | ✅ Operativo |
| **📈 Diagrama MER** | [[diagrams/diagrama_mer_vs01.drawio\|MER VS-01]] | 10 entidades, relaciones 1:N, vistas | ✅ Verificado |
| **🎨 Diagrama Roles** | [[diagrams/diagrama_roles_permisos_vs01.drawio\|Roles Visual]] | Matriz gráfica de permisos | ✅ Verificado |
| **🔄 Flujo Autorización** | [[diagrams/diagrama_flujo_autorizacion_vs01.drawio\|Flujo]] | 4 escenarios, decisiones rama | ✅ Verificado |
| **🔧 Mermaid** | [[diagrams/diagrama_operacion.mmd\|MER (Mermaid)]] | Sintaxis Mermaid para GitHub | ✅ Alternativa |
| **🚨 Diagnóstico** | [[architecture/DIAGNOSTICO_ROLES_PERMISOS\|Conflictos]] | 5 abiertos, impacto, recomendaciones | 🔴 Crítico |

---

## 🔴 5 Conflictos Activos (Prioridad)

| # | Conflicto | Impacto | Bloqueador | Acción |
|---|---|---|---|---|
| **1** | DDL sin CHECK `membership.role` | 🔴 ALTO | T-07 (migración) | Agregar CHECK SQL |
| **2** | Auditoría incompleta (faltan triggers) | 🟡 MEDIO | Ninguno | Crear 3 triggers |
| **3** | P-05 visibilidad ST bloqueada | 🟡 MEDIO | P-05 abierta | Decisión de negocio |
| **4** | vt_session constraints faltantes | 🟡 MEDIO | Ninguno | Agregar 2 constraints |
| **5** | Ecosystem_id huérfano | 🟢 BAJO | A7+ | Crear tabla (fuera VS-01) |

**Detalle:** Ver [[architecture/DIAGNOSTICO_ROLES_PERMISOS#5-conflictos-no-resueltos|Conflictos No Resueltos]] en diagnóstico.

---

## ✅ 5 Sistemas Funcionales (Verificados)

| # | Sistema | Evidencia | Producción |
|---|---|---|---|
| **1** | Identidad canónica (1:N auth) | `0001_identity_core.sql:19-23` | ✅ En vivo |
| **2** | Membresía multi-contexto | María Fuentes: 2 roles, cambio dinámico | ✅ En vivo |
| **3** | 3 roles de producto | Catálogo cerrado (no admin/member) | ✅ En vivo |
| **4** | Policy Guard en punto entrada | `@RequirePolicy()` + tests | ✅ En vivo |
| **5** | RLS en PostgreSQL | `vt_current_org()` + `vt_app_runtime` | ✅ En vivo |

---

## 🔗 Cómo Navegar

### En Obsidian Desktop
1. Abre Obsidian → "Open folder as vault" → `F:\Code\VT\docs`
2. Abre este archivo: `docs/index.md`
3. Ctrl+Click en cualquier `[[link]]` para seguir
4. Ctrl+G para ver Graph View (muestra 6 nodos conectados)

### En VS Code / Editor de Texto
- Los links `[[archivo]]` apuntan a archivos en `docs/architecture/` y `docs/diagrams/`
- Usa Ctrl+Click o síguelos manualmente

### En GitHub / Web
- Markdown de GitHub renderiza automáticamente
- Links internos → URLs relativas (funciona sin Obsidian)

---

## 📐 Coherencia MER ↔ Roles ↔ Flujo

### Validación de Referencias

✅ **MATRIZ** menciona entidades del MER:
- `membership.role` → Tabla `MEMBERSHIP` en MER (línea 300 en diagrama)
- `active_membership` (vista) → Vista en MER
- `organization.kind` → Tabla `ORGANIZATION` en MER

✅ **FLUJO** sigue decisiones de Policy Guard:
- Escenario 1: Sin sesión → 401 (Autenticación)
- Escenario 2: Sesión + Role check → 403 o 201 (Policy Guard)
- Escenario 3: Cambio de contexto → RLS revalida (multi-contexto)
- Escenario 4: Membresía revocada → 403 (vista `active_membership`)

✅ **DIAGNÓSTICO** linkeá conflictos a código:
- C-1 (DDL sin CHECK) → `0001_identity_core.sql:51` (sin restricción)
- C-4 (vt_session constraints) → `0001_identity_core.sql` (falta agregar)

---

## 🎬 Próximos Pasos (Roadmap)

### Inmediato (T-01)
- [ ] **T-07:** Migración 0004 con CHECK `role IN (...)` — [[architecture/DIAGNOSTICO_ROLES_PERMISOS#ejecutar-en-t-01-próximo-sprint|Detalles]]
- [ ] **Triggers de Auditoría:** 3 triggers para UPDATE/DELETE en `membership` — [[architecture/DIAGNOSTICO_ROLES_PERMISOS#ejecutar-en-t-01-próximo-sprint|Detalles]]

### Corto plazo (P-05)
- [ ] **Decisión de negocio:** ¿ST ve necesidades de su región? — [[architecture/DIAGNOSTICO_ROLES_PERMISOS#decidir-en-p-05-abierta|Detalles]]

### Mediano plazo (A7+)
- [ ] **Tabla `ecosystem`:** Para reportes multi-región — [[architecture/DIAGNOSTICO_ROLES_PERMISOS#diferir-a-a7-fuera-vs-01|Detalles]]

---

## 📖 Referencias

| Documento | Propósito |
|---|---|
| [[architecture/MATRIZ_ROLES_PERMISOS_VS01\|MATRIZ_ROLES_PERMISOS_VS01.md]] | Tabla de autorización operativa: 4 roles × 5 acciones |
| [[architecture/DIAGNOSTICO_ROLES_PERMISOS\|DIAGNOSTICO_ROLES_PERMISOS.md]] | Análisis de conflictos: qué está roto, prioridad, solución |
| `data/roles.md` (raíz) | Catálogo canónico de roles (autoridad) — no editable |
| `data/modelo-logico.md` (raíz) | Modelo lógico de datos (autoridad) — no editable |

---

## 🛠️ Metadata Obsidian

```yaml
type: index
related-documents:
  - architecture/MATRIZ_ROLES_PERMISOS_VS01
  - architecture/DIAGNOSTICO_ROLES_PERMISOS
  - diagrams/diagrama_mer_vs01.drawio
  - diagrams/diagrama_roles_permisos_vs01.drawio
  - diagrams/diagrama_flujo_autorizacion_vs01.drawio
conflictos-activos:
  - C-1: DDL sin CHECK (T-07)
  - C-2: Auditoría incompleta
  - C-3: P-05 visibilidad ST
  - C-4: vt_session constraints
  - C-5: Ecosystem huérfano (A7+)
estado: ✅ 5 funcionales | 🔴 5 conflictos | ⚠️ 2 bloqueados
último-update: 2026-09-22
autores: Arquitecto de Software + Experto en Datos
```

---

## 📞 Contacto

¿Preguntas sobre la arquitectura?
- Conflictos abiertos → [[architecture/DIAGNOSTICO_ROLES_PERMISOS|Diagnóstico]]
- Cómo funciona autorización → [[diagrams/diagrama_flujo_autorizacion_vs01.drawio|Flujo visual]]
- Qué puede hacer cada rol → [[architecture/MATRIZ_ROLES_PERMISOS_VS01|Matriz]]

---

**Generado automáticamente desde:** `docs/architecture/` + `docs/diagrams/`  
**Validación:** MER ↔ Roles ↔ Flujo coherentes  
**Próxima revisión:** Cuando T-07 se cierre (CHECK SQL agregado)
