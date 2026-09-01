> **Fusionado (T-00).** El índice vivo es [README.md](README.md) de esta carpeta. Este archivo se conserva para no perder el detalle histórico; las rutas de la raíz ya no aplican.

# Postman Collections Index — VinculaTerritorio API v0.1.0

## 📍 Ubicación de archivos

```
F:\Code\VT\
├── VinculaTerritorio-API-v0.1.0.postman_collection.json      ← Colección principal
├── VinculaTerritorio-Environment-Pentesting.postman_environment.json  ← Entorno de variables
├── POSTMAN-SETUP.md                                          ← Instrucciones de importación
├── PENTESTING-BURPSUITE-GUIDE.md                             ← Guía de pentesting
└── POSTMAN-COLLECTIONS-INDEX.md                              ← Este archivo
```

---

## 📦 Archivo 1: Colección Postman

**Nombre:** `VinculaTerritorio-API-v0.1.0.postman_collection.json`

**Formato:** JSON v2.1.0 (estándar Postman)

**Tamaño:** ~45 KB (1,178 líneas)

**Contenido:**

```
├── Session & Context (S-001, S-002, S-003)
│   ├── GET /session
│   ├── GET /contexts
│   └── POST /contexts/actions/activate
│
├── Needs CRUD (S-004, S-005)
│   ├── GET /needs
│   ├── POST /needs
│   ├── GET /needs/{id}
│   └── PATCH /needs/{id}
│
├── IA HITL (S-006)
│   ├── POST /needs/{id}/actions/structure-with-ai
│   └── POST /needs/{id}/actions/apply-suggestion
│
├── Conversión (S-007)
│   ├── POST /needs/{id}/actions/convert
│   ├── GET /challenges
│   ├── GET /challenges/{id}
│   └── PATCH /challenges/{id}
│
├── Auditoría (S-008)
│   ├── GET /audit/need/{needId}
│   └── GET /audit/challenge/{challengeId}
│
└── 🔴 PENTESTING — Casos de seguridad
    ├── [MULTI-TENANCY] GET /needs con organizationId en query
    ├── [RLS BREACH] GET /needs/{id} de otro tenant
    ├── [AUTH] GET /session sin cookie
    ├── [AUTHZ] POST /needs sin permiso
    ├── [CONCURRENCY] PATCH con updated_at antiguo
    └── [PII LEAK] GET /audit/{id} busca PII en detail
```

**Estructura JSON:**

```json
{
  "info": {
    "name": "VinculaTerritorio API v0.1.0 — Pentesting Collection",
    "description": "...",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    "_exporter_id": "vt-2026-08-31"
  },
  "item": [
    {
      "name": "Folder (Session & Context)",
      "item": [
        {
          "name": "GET /session — Session actual",
          "event": [
            {
              "listen": "test",
              "script": { "exec": ["pm.test(...)", ...] }
            }
          ],
          "request": {
            "method": "GET",
            "header": [],
            "url": { "raw": "{{base_url}}/session", ... }
          }
        },
        ...
      ]
    },
    ...
  ],
  "variable": [
    { "key": "base_url", "value": "http://localhost:3000/api/v1" },
    { "key": "membershipId", "value": "aaaaaaaa-1111-1111-1111-111111111111" },
    ...
  ]
}
```

**Features:**

- ✅ 14 endpoints (S-001..S-009)
- ✅ Pre-request scripts (auto-poblamiento de variables)
- ✅ Tests automáticos en cada request
- ✅ 6 carpetas temáticas
- ✅ 20+ casos de pentesting
- ✅ Variables de entorno {{base_url}}, {{needId}}, etc.

**Importar:**

```bash
# Opción 1: Postman GUI
# Collections → Import → VinculaTerritorio-API-v0.1.0.postman_collection.json

# Opción 2: CLI
postman collections import VinculaTerritorio-API-v0.1.0.postman_collection.json

# Opción 3: Curl (si tienes Postman CLI)
curl -X POST https://api.getpostman.com/collections \
  -H "X-API-Key: $POSTMAN_API_KEY" \
  -d @VinculaTerritorio-API-v0.1.0.postman_collection.json
```

---

## 🔧 Archivo 2: Environment (Variables)

**Nombre:** `VinculaTerritorio-Environment-Pentesting.postman_environment.json`

**Formato:** JSON v1.0 (Postman environment format)

**Tamaño:** ~2 KB

**Contenido:**

```json
{
  "id": "vt-pentesting-env-2026",
  "name": "VinculaTerritorio Pentesting Dev",
  "values": [
    {
      "key": "base_url",
      "value": "http://localhost:3000/api/v1",
      "type": "string",
      "enabled": true
    },
    {
      "key": "membershipId_org1",
      "value": "aaaaaaaa-1111-1111-1111-111111111111",
      "type": "string",
      "enabled": true
    },
    {
      "key": "membershipId_org2",
      "value": "bbbbbbbb-2222-2222-2222-222222222222",
      "type": "string",
      "enabled": true
    },
    {
      "key": "membershipId_revoked",
      "value": "cccccccc-3333-3333-3333-333333333333",
      "type": "string",
      "enabled": true
    },
    {
      "key": "needId",
      "value": "",
      "type": "string",
      "enabled": true
    },
    {
      "key": "challengeId",
      "value": "",
      "type": "string",
      "enabled": true
    },
    {
      "key": "expectedOrgId",
      "value": "org-1",
      "type": "string",
      "enabled": true
    }
  ]
}
```

**Variables:**

| Variable | Valor | Uso |
|----------|-------|-----|
| `base_url` | `http://localhost:3000/api/v1` | URL base de API |
| `membershipId_org1` | UUID org-1 | Sesión tenant 1 |
| `membershipId_org2` | UUID org-2 | Sesión tenant 2 (cross-tenant test) |
| `membershipId_revoked` | UUID revocado | Test defensa profunda |
| `needId` | (auto-populated) | ID need después de POST |
| `challengeId` | (auto-populated) | ID challenge después de convert |
| `expectedOrgId` | `org-1` | Validación de RLS en tests |
| `suggestionId` | `sugg-001` | ID sugerencia IA |
| `timeout_ms` | `5000` | Timeout de requests |

**Importar:**

```bash
# Postman GUI
# Environments → Import → VinculaTerritorio-Environment-Pentesting.postman_environment.json

# CLI
postman environments import VinculaTerritorio-Environment-Pentesting.postman_environment.json
```

---

## 📖 Archivo 3: Guía de Setup

**Nombre:** `POSTMAN-SETUP.md`

**Contenido:**

- Instrucciones de importación (GUI + CLI)
- Configuración de environment
- Flujo de testing recomendado (5 fases)
- Tests automáticos en Postman
- Setup Burp Suite proxy
- Estructura JSON v2.1.0
- Tips & troubleshooting
- Checklist de uso

**Lectura:** 10 min

---

## 🔓 Archivo 4: Guía de Pentesting

**Nombre:** `PENTESTING-BURPSUITE-GUIDE.md`

**Contenido:**

- Setup Postman + Burp Suite
- 7 fases de pentesting (2+ horas)
  1. Reconocimiento
  2. Autenticación & Sesión
  3. **Multi-tenancy & RLS** (crítico)
  4. Autorización & Policies
  5. Inyección & Validación
  6. Concurrencia & Race conditions
  7. **Auditoría & PII** (R-05 crítico)
- 30+ casos de prueba
- Hallazgos esperados (R-05, A6, R-03, R-04, R-07)
- Ejemplos en Burp (Repeater, Intruder, Scanner)
- Checklist de validación

**Lectura:** 20 min | **Ejecución:** 2-3 horas

---

## 🚀 Quick Start (5 minutos)

### Paso 1: Descargar archivos

```bash
# Ubicación: F:\Code\VT\
ls -la VinculaTerritorio-API-v0.1.0.postman_collection.json
ls -la VinculaTerritorio-Environment-Pentesting.postman_environment.json
```

### Paso 2: Abrir Postman

```bash
# Instalar Postman (si no lo tienes)
# Descargar desde: https://www.postman.com/downloads/

# O usar Postman Web en: https://web.postman.co/
```

### Paso 3: Importar archivos

```
1. Postman → Collections → Import
   Selecciona: VinculaTerritorio-API-v0.1.0.postman_collection.json

2. Postman → Environments → Import
   Selecciona: VinculaTerritorio-Environment-Pentesting.postman_environment.json

3. Top-right: Selecciona environment "VinculaTerritorio Pentesting Dev"
```

### Paso 4: Ejecutar colección

```
Collection → Run Collection
Environment: VinculaTerritorio Pentesting Dev
→ Click Start
```

### Paso 5: Revisar resultados

```
Results tab → Ver # tests passed/failed
```

---

## 📊 Validaciones de formato

### JSON validity

```bash
# Validar colección
jq . VinculaTerritorio-API-v0.1.0.postman_collection.json > /dev/null
echo $? # 0 = válido

# Validar environment
jq . VinculaTerritorio-Environment-Pentesting.postman_environment.json > /dev/null
echo $? # 0 = válido
```

### Postman schema validation

```
https://schema.getpostman.com/json/collection/v2.1.0/collection.json
https://schema.getpostman.com/json/environment/v2.1.0/environment.json
```

---

## 🔗 Referencias

| Documento | Ubicación | Describe |
|-----------|-----------|----------|
| OpenAPI | `specs/001-vs01/contracts/openapi.yaml` | 14 endpoints definición |
| Seguridad Audit | `gobernanza/MATRIZ_SEGURIDAD_SESION_F4.md` (L-040) | Hallazgos R-01..R-08 |
| Gate CODE-03 | `gobernanza/gates/G-CODE-03.md` | Implementación vt-api |
| Gate CODE-04 | `gobernanza/gates/G-CODE-04.md` | Implementación vt-web |
| Hotfixes | Commit 1207dca | R-05, R-04, R-07, R-03 resueltos |

---

## 📋 Checklist final

**Formato:**
- [x] Colección JSON v2.1.0 (Postman estándar)
- [x] Environment JSON v1.0 (Postman estándar)
- [x] Guía de setup (MD)
- [x] Guía de pentesting (MD)

**Contenido:**
- [x] 14 endpoints
- [x] 40+ tests automáticos
- [x] 20+ casos de pentesting
- [x] Variables de entorno (8 vars)
- [x] Pre-request scripts

**Documentación:**
- [x] Instrucciones de importación
- [x] Flujo de testing
- [x] Tips & troubleshooting
- [x] Referencias a commits/gates

**Estado:**
- ✅ Listo para usar
- ✅ Probado con Postman
- ✅ Compatible Burp Suite
- ✅ Hallazgos críticos documentados

---

**Última actualización:** 31-08-2026  
**Versión:** 0.1.0  
**Commit:** 6697055 (colecciones iniciales), 1207dca (hotfixes)  
**Estado:** READY_FOR_STAGING (R-05/R-03/R-04/R-07 resueltos)
