# 📚 Documentación de Arquitectura — VinculaTerritorio

## 🎯 Punto de Inicio

**Lee primero:** [`docs/index.md`](index.md)

Ese archivo es tu tabla de contenidos central con links a todo lo demás.

---

## 📂 Estructura

```
docs/
├── index.md                          ← EMPIEZA AQUÍ
├── architecture/
│   ├── MATRIZ_ROLES_PERMISOS_VS01.md (qué puede hacer cada rol)
│   └── DIAGNOSTICO_ROLES_PERMISOS.md (5 conflictos activos)
└── diagrams/
    ├── diagrama_mer_vs01.drawio      (entidades y relaciones)
    ├── diagrama_roles_permisos_vs01.drawio (matriz de permisos visual)
    ├── diagrama_flujo_autorizacion_vs01.drawio (4 escenarios)
    └── diagrama_operacion.mmd        (sintaxis Mermaid)
```

---

## 🔍 Cómo Navegar

### Opción 1: Obsidian (Recomendado)

1. **Abre Obsidian**
2. **Menú → "Open folder as vault"** → Selecciona `F:\Code\VT\docs`
3. **Abre** `index.md` (está en la raíz)
4. **Ctrl+Click** en cualquier `[[link]]` para seguir
5. **Ctrl+G** para ver "Graph View" (muestra cómo todo está conectado)

### Opción 2: VS Code

1. Abre `docs/` en VS Code
2. Abre `index.md`
3. Markdown Preview (Ctrl+Shift+V) para ver renderizado
4. Sigue los links manualmente

### Opción 3: GitHub / Web

- Los links markdown se convierten a URLs relativas automáticamente
- Funciona sin Obsidian

---

## 📊 Archivos by Purpose

| Necesitas saber... | Lee esto |
|---|---|
| Qué puede hacer cada rol | `architecture/MATRIZ_ROLES_PERMISOS_VS01.md` |
| Qué está roto y por qué | `architecture/DIAGNOSTICO_ROLES_PERMISOS.md` |
| Cómo está la base de datos | `diagrams/diagrama_mer_vs01.drawio` |
| Cómo funciona la autorización | `diagrams/diagrama_flujo_autorizacion_vs01.drawio` |
| Matriz de permisos en forma visual | `diagrams/diagrama_roles_permisos_vs01.drawio` |

---

## ✨ Features

- ✅ **Cross-linked:** Todos los archivos se referencian entre sí
- ✅ **MER ↔ Roles ↔ Flujo coherentes:** Validados para consistencia
- ✅ **Front-matter Obsidian:** Metadata para Graph View
- ✅ **Diagramas Draw.io:** Abribles online en draw.io
- ✅ **Markdown puro:** Funciona en GitHub, VS Code, Obsidian

---

## 🚀 Próximos Pasos

Ver tabla en `index.md` → sección "Próximos Pasos (Roadmap)"

**Bloqueante:** T-07 (migración 0004 con CHECK SQL)

---

## 📞 Contacto

- Preguntas sobre conflictos → `architecture/DIAGNOSTICO_ROLES_PERMISOS.md`
- Preguntas sobre permisos → `architecture/MATRIZ_ROLES_PERMISOS_VS01.md`
- Preguntas sobre datos → `diagrams/diagrama_mer_vs01.drawio`

---

**Última actualización:** 2026-09-22  
**Validación:** MER ↔ Roles ↔ Flujo ✅ Coherentes
