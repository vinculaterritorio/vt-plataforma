# Postman Collections — VinculaTerritorio API v0.1.0

## Archivos

| Archivo | Descripción | Versión |
|---------|-------------|---------|
| `VinculaTerritorio-API-v0.1.0.postman_collection.json` | Colección completa (14 endpoints + casos pentesting) | v2.1.0 |
| `VinculaTerritorio-Environment-Pentesting.postman_environment.json` | Variables de entorno (dev, test, producciones) | 1.0 |
| `PENTESTING-BURPSUITE-GUIDE.md` | Guía de pentesting con Burp Suite | 1.0 |

---

## 1. Importar en Postman

### Opción A: GUI Postman (Recomendado)

```
1. Abrir Postman (Desktop o Web)
2. Collections → Import → Select Files
3. Seleccionar: VinculaTerritorio-API-v0.1.0.postman_collection.json
4. Click Import
5. Environments → Import → Select Files
6. Seleccionar: VinculaTerritorio-Environment-Pentesting.postman_environment.json
7. Click Import
```

### Opción B: CLI Postman

```bash
# Instalar Postman CLI (opcional)
npm install -g postman

# Importar colección
postman collections import VinculaTerritorio-API-v0.1.0.postman_collection.json

# Importar environment
postman environments import VinculaTerritorio-Environment-Pentesting.postman_environment.json
```

---

## 2. Configurar Environment

**En Postman UI:**

1. Top-right: `No Environment` dropdown
2. Select: `VinculaTerritorio Pentesting Dev`
3. Click el ojo (👁️) para ver variables activas

**Variables automáticamente pobladas:**

| Variable | Valor inicial | Se llena con |
|----------|-------------|-------------|
| `base_url` | `http://localhost:3000/api/v1` | (manual si cambias host) |
| `membershipId_org1` | `aaaaaaaa-1111-1111-1111-111111111111` | Primera sesión (org-1) |
| `membershipId_org2` | `bbbbbbbb-2222-2222-2222-222222222222` | Segunda sesión (org-2 cross-tenant test) |
| `needId` | (vacío) | POST /needs → se guarda automáticamente |
| `challengeId` | (vacío) | POST /needs/{id}/convert → se guarda automáticamente |

---

## 3. Flujo de testing recomendado

### Fase 1: Setup (2 min)

```
1. POST /contexts/actions/activate
   Body: { "membershipId": "{{membershipId_org1}}" }
   → Obtiene cookie vt_sid (Postman la maneja automáticamente)
   
2. GET /session
   → Valida que sesión está activa (Status 200)
```

### Fase 2: CRUD Needs (10 min)

```
3. POST /needs — Crear necesidad
   → Guarda {{needId}} automáticamente
   
4. GET /needs — Listar (verifica RLS: solo del tenant actual)
   
5. GET /needs/{{needId}} — Detalle

6. PATCH /needs/{{needId}} — Actualizar (prueba optimistic lock)
```

### Fase 3: IA + Conversión (5 min)

```
7. POST /needs/{{needId}}/actions/structure-with-ai
   → Retorna sugerencias (o 503 degradado)

8. POST /needs/{{needId}}/actions/apply-suggestion
   → Audita con disposition + performed_by_ai

9. POST /needs/{{needId}}/actions/convert
   → Guarda {{challengeId}} automáticamente
```

### Fase 4: Auditoría (3 min)

```
10. GET /audit/need/{{needId}}
    → Valida que detail contiene SOLO IDs (sin PII)
    
11. GET /audit/challenge/{{challengeId}}
    → Historial del desafío
```

### Fase 5: Pentesting (Variable)

```
— 🔴 SECURITY TESTS (carpeta en colección)
  [MULTI-TENANCY] GET /needs con organizationId en query
  [RLS BREACH] GET /needs/{id} de otro tenant
  [AUTH] GET /session sin cookie
  [AUTHZ] POST /needs sin permiso
  [CONCURRENCY] PATCH con updated_at antiguo
  [PII LEAK] GET /audit/{id} valida detail
```

---

## 4. Tests automáticos en Postman

**Cada endpoint tiene Tests tab con validaciones:**

```javascript
// Ejemplo: GET /session test
pm.test('Status 200 o 401', function() {
  pm.expect([200, 401]).to.include(pm.response.code);
});

// Los tests se ejecutan automáticamente tras cada request
// Ver resultados en Test Results tab (abajo)
```

**Ejecutar tests en batch:**

```
Collection → Run Collection
Environment: VinculaTerritorio Pentesting Dev
→ Results: # tests passed/failed
```

---

## 5. Configurar Burp Suite Proxy

**Interceptar traffic en Burp mientras ejecutas Postman:**

### Setup Postman → Burp

```
Postman Settings (⚙️) → Proxy
  Proxy Server: ON
  Host: 127.0.0.1
  Port: 8080
```

### Setup Burp

```
Burp Suite → Proxy → Options
  Proxy Listeners: 127.0.0.1:8080 (listening)
```

### Verificar

```
1. Postman: Send any request
2. Burp: Proxy → HTTP History
   → Verás la request capturada
```

---

## 6. Estructura JSON (v2.1.0 Postman)

**Formato estándar de colección Postman:**

```json
{
  "info": {
    "name": "VinculaTerritorio API v0.1.0 — Pentesting Collection",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [
    {
      "name": "Folder name",
      "item": [
        {
          "name": "Request name",
          "request": {
            "method": "GET",
            "url": { "raw": "{{base_url}}/endpoint", ... }
          },
          "test": { "script": { "exec": [...] } }
        }
      ]
    }
  ],
  "variable": [
    { "key": "base_url", "value": "http://localhost:3000/api/v1" }
  ]
}
```

**Validación en línea:**
```bash
# Verificar que JSON es válido
jq . VinculaTerritorio-API-v0.1.0.postman_collection.json > /dev/null && echo "✓ JSON válido"
```

---

## 7. Environment File Format (v1.0)

**Estructura estándar:**

```json
{
  "id": "unique-id",
  "name": "Environment name",
  "values": [
    { "key": "var_name", "value": "default_value", "type": "string", "enabled": true }
  ]
}
```

**Cambiar valores en Postman UI:**
- Click ojo (👁️) → Edit → Modify variables
- O usar Pre-request scripts para asignar dinámicamente

---

## 8. Tips & Troubleshooting

### Cookies no se guardan

```
Postman → Settings → General
  [✓] Automatically follow redirects
  [✓] Preserve base URL headers
```

### Tests no se ejecutan

```
Cada request debe tener Tests tab completado
Collection Runner lo ejecuta automáticamente
```

### Variables no se expanden

```
Sintaxis: {{variable_name}}
Verificar que Environment está seleccionado (top-right)
```

### Proxy Burp no intercepta

```
1. Postman proxy: ON a 127.0.0.1:8080
2. Burp listening a 127.0.0.1:8080
3. Probar con: curl -x http://127.0.0.1:8080 <url>
```

---

## 9. Referencias

- **Postman Schema:** https://schema.getpostman.com/json/collection/v2.1.0/
- **OpenAPI Spec:** `specs/001-vs01/contracts/openapi.yaml`
- **Pentesting Guide:** `PENTESTING-BURPSUITE-GUIDE.md`
- **Security Audit:** `gobernanza/MATRIZ_SEGURIDAD_SESION_F4.md` (L-040)

---

## 10. Checklist de uso

- [ ] Importar colección `.json`
- [ ] Importar environment `.json`
- [ ] Seleccionar environment en Postman UI
- [ ] POST /contexts/actions/activate con membershipId_org1
- [ ] GET /session verifica Status 200
- [ ] Ejecutar colección (Collection Runner)
- [ ] Revisar Test Results (% passed)
- [ ] Configurar Burp proxy (opcional pentesting)
- [ ] Ejecutar casos de seguridad (🔴 SECURITY TESTS)
- [ ] Exportar resultados (Generate Report en Burp)

---

**Última actualización:** 31-08-2026  
**Versión:** 0.1.0  
**Endpoints:** 14 (S-001..S-009)  
**Tests:** 40+ casos (funcionales + seguridad)
