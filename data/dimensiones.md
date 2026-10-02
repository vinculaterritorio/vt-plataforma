# D4 — Modelo dimensional canónico (indicadores)

**Módulo:** F1-D4 · **Rol:** DATA-ARCH + BI · **Cierra:** BI-03 (propuesto; ADR-061 formaliza)
**Fuentes:** VT-M10-RF-004 ("ámbito temporal, institucional o regional"), VT-M10-RF-006 ("agregar métricas sólo cuando sean compatibles"), VT-DAT-013 (Definition≠Measurement), VT-DAT-005 (ámbito inequívoco) — ANX-01 · Estrategia §6.13 ("niveles de proyecto, institución, región y administración global") · B4 §89-90 · ADR: `vinculaterritorio-repo/docs/adr/ADR-061-dimensiones-indicadores.md`

## 1. Dimensiones canónicas

| Dimensión | Niveles (grano fino → grueso) | Fuente del nivel | Estado |
|---|---|---|---|
| **Tiempo** | día → semana → mes → trimestre → año | `created_at`/`occurred_at` (timestamptz, D1) | Definida |
| **Territorio** | comuna → región → país | `need.commune_cut` → `comuna.cut` → `comuna.region_codigo` (catálogo `0057`, columna `0069`; #296). Resto en brecha B-02: necesidades con `territory` en texto y sin código | Propuesta — ver §3.1 y §3.3 |
| **Organización** | unidad → organización → ecosistema → plataforma | `unit` (B-03) → `organization` → `ecosystem` (B-01) | Propuesta — 2 niveles sin tabla |
| **Módulo** | funcionalidad → módulo (M01–M13) | ANX-08 Catalogo_Modulos | Definida |
| **Perfil/rol** | rol de membresía | `membership.role` (D1 §1.5) | Definida |
| **Estado del objeto** | según CHECK del DDL (`need.status`, `challenge.status`) | D1 §1.6-1.7 | Definida |

## 2. Reglas de compatibilidad de agregación (VT-M10-RF-006)

1. **Sumar solo dentro de la misma dimensión y grano.** Una medición con ámbito organización no se suma con una de ámbito ecosistema sin declarar la conversión.
2. **El ámbito viaja con la medición** (VT-DAT-005): toda `IndicatorMeasurement` futura lleva las claves dimensionales explícitas; nada "global implícito".
3. **Subir de grano = agregar; bajar = prohibido** (no se reparte un agregado hacia abajo).
4. **Tiempo:** ventanas móviles (M-02) no se suman entre sí; solo se comparan punto a punto.
5. **Comparaciones interinstitucionales:** siempre a grano organización o superior, nunca unidad de otra organización, y sujetas a small-N (`privacidad.md` §3) — VT-M10-RF-007/008.
6. **Distinción atribución/contribución/correlación (Estrategia §11.27):** hasta que exista metodología (M-15 [VACÍO]), ningún tablero rotula un agregado como "resultado atribuible".

## 3. Decisiones abiertas

### 3.1 Jerarquía territorial
El corpus usa comuna y región (prototipo `TERRITORIOS`, Estrategia §6.13); la división oficial chilena incluye **provincia** entre ambas. `[VACÍO: ¿se incorpora el nivel provincia y se adopta el código único territorial (CUT) como clave? | DATA-ARCH + Product | BI-03]` — recomendación del agente: adoptar CUT desde B-02 para evitar re-mapeo posterior.

### 3.2 Ecosistema ≠ región
WF-02 trata ecosistema como ámbito de actuación ("Ecosistema Ñuble"); la Estrategia §11.29 compara Ñuble–Biobío. ¿Ecosistema ≡ región (1:1) o puede haber ecosistemas subregionales/plurirregionales? `[VACÍO | Product + Sponsor | B-01]` — condiciona la FK de B-01.

### 3.3 Qué hace HOY el código con el territorio de la necesidad (#296, 02-10-2026)
Esto describe lo construido; no contesta §3.1 (provincia y CUT como clave siguen siendo decisión humana).

- **Escritura:** `POST`/`PATCH /needs` aceptan `communeCut`, lo validan contra `comuna` y guardan `need.commune_cut`; `territory` pasa a ser el nombre oficial. El formulario (el mismo al registrar y al editar) elige la comuna de la lista y manda el código. El API **sigue aceptando** `territory` solo, como texto libre, para clientes anteriores: rechazarlo es decisión de producto y no está tomada.
- **Lectura por código:** `GET /needs?communeCut=` y `?territorio=comuna|texto|ninguno`; la exportación CSV lleva `comuna_cut`, `region_codigo` y `region`; `porTerritorio` del snapshot agrupa por la comuna del catálogo y cada celda dice su `communeCut` (`null` = texto sin conciliar, «Sin territorio» o el grupo bajo k).
- **Lo anterior:** `apps/api/src/tools/conciliar-territorio.cli.ts` asigna código sólo cuando el texto nombra exactamente una comuna, y lista las que no. Esas conservan su texto y se agrupan por él: **no son la dimensión canónica**. Se encuentran con `?territorio=texto` y una persona les elige la comuna en la ficha.
- **Grano:** el nivel región se deriva del catálogo (`comuna.region_codigo`); no hay columna de provincia.

## Anclado en evidencia
VT-M10-RF-004/006/007/008, VT-DAT-005/013 (ANX-01); Estrategia §6.13/§11.27/§11.29; D1 §1.5-1.7; B4 §89-90.

## Vacíos que requieren decisión humana
§3.1 (provincia/CUT), §3.2 (semántica de ecosistema); dos niveles dimensionales dependen de tablas en brecha (B-01, B-03).

**Mini-gate D4:** APPROVE_WITH_FINDINGS. Objeción CONTRA acogida: *"declarar 'territorio' dimensión canónica cuando la columna real es texto libre es prometer lo que el modelo no soporta (patrón X-01)"* → la dimensión queda condicionada a B-02 y así se rotula. Desde #296 la columna real con código existe y se escribe (§3.3); la condición sigue vigente para las necesidades que conservan texto sin código.
