# P-31 — Estrategia Multi-Región (Ñuble → Nacional)

**Originada:** 2026-09-07 (usuario, consideración de escala)  
**Impacto:** Landing page, modelo de datos (B-01), autorización, UX de selección  
**Bloquea:** Escalabilidad post-VS-01  
**Requiere decisión:** Sponsor + Product  

---

## El problema

**VS-01 está diseñado para Ñuble.** La pregunta: ¿cómo escala a otras regiones sin quebrantos?

```
Hoy (Ñuble):
  Landing → Login → Activar contexto (org) → Ver necesidades

Futuro (3 regiones):
  Landing → ¿Elegir región? → Login → Activar contexto → Ver necesidades
```

**Preguntas concretas:**
1. ¿Una región es una **entidad de datos** (tabla `ecosystem`) o un **concepto operativo** (instancia separada)?
2. ¿Un usuario puede pertenecer a múltiples regiones, o es de una sola?
3. ¿Cómo se provisiona una región nueva: automatizado o manual?
4. ¿La landing page muestra todas las regiones o redirige a la del usuario?

---

## Opciones (sin resolver, para que decidas)

### Opción A: **Región como Ecosystem (resuelve B-01)**

**Modelo:**
```
Ecosystem (Región)
  ├─ Ñuble
  ├─ Biobío
  └─ Santiago

Organization (Tenant)
  ├─ UnACh (Ñuble)
  ├─ UBB (Biobío)
  └─ PUC (Biobío)

Membership
  └─ María: UnACh (Ñuble) + gestor_institucional
```

**Base de datos:**
```sql
-- Resuelve B-01
CREATE TABLE ecosystem (
  id uuid PRIMARY KEY,
  name text NOT NULL,           -- 'Ñuble', 'Biobío', etc.
  display_name text NOT NULL,   -- 'Región de Ñuble'
  country_code text NOT NULL,   -- 'CL'
  region_code text NOT NULL,    -- 'XV' (PAIS code)
  created_at timestamptz
);

-- organization.ecosystem_id ahora tiene FK
ALTER TABLE organization 
  ADD CONSTRAINT fk_ecosystem 
  FOREIGN KEY (ecosystem_id) REFERENCES ecosystem(id);
```

**UX Landing:**
```
┌─────────────────────────────┐
│   VinculaTerritorio         │
│   Conecta fondos con...     │
├─────────────────────────────┤
│                             │
│  Selecciona tu región:      │
│  [x] Ñuble                  │
│  [ ] Biobío                 │
│  [ ] Metropolitana          │
│                             │
│  [Ingresar con Google]      │
└─────────────────────────────┘
```

**Ventaja:** SaaS centralizado, una BD, N regiones.  
**Desventaja:** Requiere decisión sobre usuarios cross-región (¿María puede ser gestor en Ñuble Y Biobío?).

---

### Opción B: **Región como atributo de Organization.kind**

**Modelo:**
```
organization.kind = 'territorio:ñuble' | 'territorio:biobio'
organization.kind = 'universidad'      (sin región, multi-región)
```

**Problema:** 
- Contaminación de semántica (kind mezcla tipo + ubicación)
- Complicaría autorización (`role` + `kind` + región = 3 dimensiones)
- No resuelve B-01

**Ventaja:** Cambio mínimo en DDL.  
**Desventaja:** Frágil, no escala bien.

---

### Opción C: **Multi-Instancia (Deploy por Región)**

**Modelo:**
```
vt-ñuble.vinculaterritorio.cl   (instancia separada)
vt-biobio.vinculaterritorio.cl  (instancia separada)
vt-metro.vinculaterritorio.cl   (instancia separada)
```

**Ventaja:** Aisla regiones, ciclos de deploy independientes.  
**Desventaja:** 
- Deja de ser SaaS (es multi-SaaS)
- Sincronización de datos entre instancias (necesario para reportería nacional)
- Costo operativo 3x

**Usar solo si:** requisito regulatorio de aislamiento total.

---

## Impacto técnico según opción

### Si eliges **Opción A (Ecosystem — RECOMENDADO)**

**Cambios en código/datos:**

| Componente | Cambio | Esfuerzo | Cuándo |
|---|---|---|---|
| **BD** | Crear tabla `ecosystem` + FK + datos seed (4 regiones) | ~2h | Pre-VS-02 |
| **Landing page** | Picker de región (selector o radio buttons) | ~1d | R-2b o R-5 |
| **Auth flow** | POST /login: `?ecosystem=ñuble` query param | ~2h | POST CODE-05 |
| **API** | Endpoints auto-filtran por `context.ecosystem` (heredado de `org.ecosystem_id`) | ~1h (ya en RLS) | POST T-13 |
| **UI** | Header muestra región actual + CTA para cambiar | ~3h | R-2b |
| **Modelo datos** | `data/modelo-logico.md` actualizado, B-01 ✅ CIERRE | ~1h | Esta sesión |

**Migración de datos:**
```sql
-- Seeding inicial
INSERT INTO ecosystem (id, name, display_name, country_code, region_code) VALUES
  (uuid_generate_v4(), 'Ñuble', 'Región de Ñuble', 'CL', 'XVI'),
  (uuid_generate_v4(), 'Biobío', 'Región de Biobío', 'CL', 'VIII'),
  (uuid_generate_v4(), 'Metropolitana', 'Región Metropolitana', 'CL', 'RM'),
  (uuid_generate_v4(), 'Valparaíso', 'Región de Valparaíso', 'CL', 'V');

-- Backfill (post-migration)
UPDATE organization SET ecosystem_id = (SELECT id FROM ecosystem WHERE name='Ñuble') 
  WHERE legal_name IN ('UnACh', 'UBB', ...);
```

**Datos:**
```
ecosystem.ñuble → organization.UnACh, organization.UBB (if cross-region)
```

---

## Recomendación

**Opción A (Ecosystem)** es la única que escala sin quebrantos:
- ✅ SaaS centralizado (una BD, N regiones)
- ✅ Resuelve B-01 (brecha abierta desde F1)
- ✅ Autorización clara (`context.ecosystem` + `context.organization`)
- ✅ Landing page intuitiva (selector de región)
- ✅ Usuarios pueden ser multi-región si Product decide

**Costo técnico:** ~1.5 días de desarrollo post-VS-01.  
**Costo estratégico:** Define modelo de datos para próximos 3 años.

---

## Próximos pasos (orden de ejecución)

### Inmediato (esta sesión)

1. **Dueño decide:** Opción A / B / C / otra
2. **Si A:** documentar en P-31 la decisión + actualizar `data/modelo-logico.md` con tabla `ecosystem`

### Post-VS-01 (R-5 o R-6)

Si se eligió A:
1. Crear migración `0006_ecosystem.sql` (tabla + seed 4 regiones)
2. Actualizar landing page (picker región)
3. Extender auth flow POST /login con query param `ecosystem`
4. Tests: usuario de Ñuble no ve orgs de Biobío (RLS por ecosystem)

---

## Notas

- **NO bloquea VS-01.** Ñuble corre hoy sin ecosystem (nullable).
- **B-01 se resuelve como P-31.** Una decisión, no dos.
- **Usuarios cross-región:** Pregunta abierta para Product (¿María gestor en Ñuble puede ser representante en Biobío?). Datos soportan ambos; autorización depende de policy.
- **Landing page hoy:** `localhost:3000` → login directo. Post P-31: selector región → login.

---

**Espera decisión del dueño.**  
**Documentado:** 2026-09-07  
**Referencia:** B-01, `modelo-logico.md` §5.1, `definicion/02_Baseline_Controlado/Arquitectura/B4` §patrón multi-instancia vs multi-tenant
