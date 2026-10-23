# Propuesta de decisión — Canal Territorial de Ingesta: comunidades → VinculaTerritorio

**Fecha:** 2026-10-19 · **Estado:** propuesta para decisión del equipo · **Audiencia:** equipo plataforma (backend, frontend, IA), gobernanza y VCM UNACH

**Especificación vigente (20-10-2026):** [`ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md`](ESPECIFICACION_CANAL_TERRITORIAL_2026-10-20.md). Este archivo conserva el pedido del 19-10. Donde difiera (formulario con sesión, rol `gestor_regional`, visibilidad y deduplicación), manda la especificación.
**Contexto:** 21 comunas de Ñuble levantan diagnóstico territorial; UNACH Vinculación con el Medio quiere asociar necesidades a asignaturas y proyectos (~100–120 por semestre); la Seremi quiere observar el territorio. La pregunta que este documento responde: **¿cómo deja entrar VinculaTerritorio al gestor comunal sin crear un segundo sistema?**

---

## 1. Respuestas cortas a las tres preguntas

**1. ¿Es necesario levantar otra plataforma similar? — No.**
El flujo completo que se necesita ya existe y funciona en VinculaTerritorio: necesidad en borrador → IA que estructura → validación humana → desafío → matching → proyecto → evidencia → indicador → repositorio. Levantar una plataforma paralela duplicaría la máquina de estados, partiría las reglas de admisibilidad en dos, duplicaría la superficie de seguridad y privacidad, y obligaría a mantener dos productos. El problema real no es el flujo: **es que hoy no existe una puerta de entrada para el actor comunal.**

**2. ¿Podemos usar algo más cercano a VinculaTerritorio pero para comunidades? — Sí: es VinculaTerritorio mismo, con un nuevo tipo de organización "actor territorial".**
"Para comunidades" no es un producto nuevo: es un **rol** (gestor comunal, municipalidad, organización territorial) y un **formulario** sobre la misma instancia de VT. Misma base de datos, misma trazabilidad, un solo sistema verdadero. La comunidad entra como participante que genera valor de red —exactamente como ya entran las empresas— y quien paga sigue siendo quien recibe capacidad de gestión (universidad, GORE): el principio comercial no cambia.

**3. ¿Cómo resolver esta oportunidad a través de la tecnología? — Extendiendo tres bordes del pipeline existente y firmando la gobernanza antes de abrir la puerta.**
- **Borde 1 (nuevo):** formulario público de ~3 minutos que crea la necesidad en estado `draft`.
- **Borde 2 (nuevo):** importación CSV para el diagnóstico que UNACH ya está levantando (no re-ingresar a mano).
- **Borde 3 (nuevo):** tipo de organización "actor territorial" en el modelo de permisos.
- **Gobernanza (no técnica, obligatoria):** quién valida, qué se hace público, y qué pasa con el acceso Seremi.

Todo lo demás —estructuración con IA, admisibilidad, conversión a desafío, matching, indicadores— **ya está construido y verificado** (sección 3).

### 1.1 La pregunta directa: ¿cómo se resuelve esto HOY, desde VinculaTerritorio o desde otra plataforma?

| Vía | ¿Resuelve el ciclo completo? | Qué implica "resolverlo hoy" | Plazo |
|---|---|---|---|
| **VinculaTerritorio (extender tres bordes)** | **Sí. Es hoy la única vía que cierra el ciclo** necesidad → desafío → matching → proyecto → indicador, con trazabilidad, IA y cercos de datos ya operativos | Formulario público + importación CSV + tipo de organización "actor territorial", sobre lo ya construido | **~2 semanas** |
| Formularios de terceros + planillas (Google Forms, Typeform, Excel) | **No: captura, no resolución.** Recolecta el diagnóstico, pero no estructura con IA, no convierte en desafío, no matchea con asignaturas, no rinde indicadores ni evidencia; los datos personales quedan en servidores ajenos y la deduplicación es manual | Útil solo como puente temporal para el CSV que UNACH ya tiene levantado | ~1 semana (puente) |
| Plataformas de observatorio, GIS o participación ciudadana (las que usan hoy municipios y GORE) | **No:** visualizan el territorio, pero no operan el ciclo con instituciones de educación superior ni el matching académico | Ninguna: no son sustituto del flujo | — |
| Construir una plataforma nueva "para comunidades" | Resolvería, pero exigiendo reconstruir en meses lo que VT ya tiene (máquina de estados, admisibilidad, IA, matching, aislamiento de datos), con doble mantención y dos fuentes de verdad | Re-hacer el producto | Meses |

**Respuesta afirmativa:** hoy esta oportunidad se resuelve desde VinculaTerritorio, en ~2 semanas, sin crear una plataforma nueva. La alternativa que realmente existe en el mercado no es "otra plataforma equivalente" —no hay una con este ciclo y estos cercos— sino formularios y planillas: levantan datos pero no resuelven, y al mes el diagnóstico de 21 comunas es una planilla más. Construir otra plataforma es reconstruir VT. La decisión, entonces, no es "VT u otra plataforma": es "VT versus planillas".

---

## 2. La oportunidad en una página

| Quién | Qué quiere | Qué aporta |
|---|---|---|
| Gestor comunal (21 comunas) | Que su necesidad llegue a quien puede resolverla | Problemas reales del territorio, evidencia, contraparte local |
| UNACH (VCM) | Ordenar el diagnóstico de 21 comunas y conectarlo con asignaturas/proyectos | Canal, credibilidad, validadores, capacidades académicas |
| Seremi | Visión territorial (brechas por comuna/sector) | Rol observador — hoy no paga |
| VinculaTerritorio | Masa crítica territorial + primer caso de inteligencia regional | La plataforma: trazabilidad, IA, matching, indicadores |

El gancho comercial: el primer diagnóstico territorial estructurado de Ñuble es también el **demo de venta de la Licencia Gobierno Regional** (48 UF/mes) que está en validación.

---

## 3. Qué ya existe en la plataforma (verificado en código, 19-10-2026)

| Capacidad | Estado | Evidencia |
|---|---|---|
| Necesidad (need) con estados `draft → structured → converted → archived` | **Existe** | `apps/api/src/modules/needs/need.service.ts:318` |
| Edición solo en borrador; bloqueo posterior | **Existe** | `need.service.ts:680` (`NO_ES_BORRADOR`) |
| Conversión necesidad → desafío | **Existe** | `need.service.ts:802-814` |
| IA que sugiere y persona que decide (`SuggestionEmitted`) | **Existe** | `apps/api/src/modules/ai/sugerencias.repo.ts` |
| Política centralizada de quién admite | **Existe** | `apps/api/src/common/quien-decide-admisibilidad.ts` |
| Lectura del organismo estatal sin filtro territorial (rol Seremi/GORE) | **Existe** | `need.service.ts:403-407` (`organizationKind === "estado"`) |
| Catálogo de comunas por código CUT (346 comunas, sin errores de tipeo) | **Existe** | filtro por CUT, `need.service.ts:324-326` |
| Admisibilidad entre organizaciones e institución invitada que responde | **Existe** | tests M03/M04: `m03-admisibilidad-entre-organizaciones-http.test.ts`, `m04-la-invitada-lee-y-responde-http.test.ts` |
| Preservación del texto original de la necesidad ajena | **Existe** | `necesidad-ajena-texto-original-http.test.ts` |
| Formulario público de ingesta | **No existe** | ← construir (borde 1) |
| Tipo de organización "actor territorial" | **No existe** | ← construir (borde 3) |
| Importación CSV masiva | **No existe** | ← construir (borde 2) |

Conclusión de la tabla: el trabajo nuevo es **ingesta y permisos**, no lógica de negocio.

---

## 4. El flujo propuesto (completo, de punta a punta)

```
 GESTOR COMUNAL / MUNICIPALIDAD              UNACH (VCM)                    RED VT
        |                                        |                             |
        v                                        |                             |
  ┌─────────────────────────┐                    |                             |
  │ Canal A: formulario     │                    |                             |
  │ público ~3 minutos      │                    |                             |
  │ Canal B: CSV (diagnóstico│                   |                             |
  │ UNACH ya levantado)     │                    |                             |
  └───────────┬─────────────┘                    |                             |
              v                                  |                             |
     NEED.status = draft   ── IA contextual: estructura, clasifica,
              |                 detecta faltantes (SuggestionEmitted, existe)
              v                                  |                             |
     Validación humana UNACH-VCM <───────────────┤                             |
     · ¿admisible? · ¿prioridad? · ¿visibilidad? │                             |
              | aprobada                         |                             |
              v                                  |                             |
     NEED.status = structured → converted        │                             |
              v                                  │                             │
     CHALLENGE visible según nivel (comuna /     │                             │
     ecosistema / público — decide el validador, ├────────────────────────────>│
     no el autor)                                │          Matching M03 contra  │
              │                                  │          capacidades UNACH    │
              │                                  │          (carreras, asignaturas)│
              v                                  │                   │         │
     PROYECTO → EVIDENCIA → INDICADOR (M10) → REPOSITORIO <─────────────────────┘

  SEREMI: entrada lateral de SOLO LECTURA (organizationKind "estado", ya existe).
  Observa el tablero territorial. No ingresa, no valida, no ve datos confidenciales.
```

Tres reglas del flujo, explícitas:
1. **La IA propone, una persona dispone.** El gestor nunca "llena la plataforma": escribe libre, la IA ordena, UNACH valida.
2. **La visibilidad no la elige quien ingresa.** El formulario puede *sugerir* visibilidad; la decide el validador en admisibilidad. Por defecto: comuna/ecosistema.
3. **El flujo de estados no se toca.** Se usa la máquina existente `draft → structured → converted`; el formulario y el CSV solo son dos nuevas maneras de crear el mismo `draft`.

---

## 5. Captura de la data

### 5.1 Formulario público (canal principal — borde 1)

| Campo (lenguaje del gestor) | Tipo | Oblig. | Destino técnico |
|---|---|---|---|
| Organización + comuna | selector de catálogo CUT | sí | organización "actor territorial" + comuna por código |
| Sector del problema (salud, educación, vivienda, medioambiente, personas mayores, juventud…) | selector de taxonomía | sí | clasificación del need |
| Descripción del problema, en palabras del territorio | texto libre | sí | texto original, se preserva **verbatim** (ya existe ese comportamiento) |
| ¿Quiénes se ven afectados y cuántos aprox.? | texto + número | no | estimación de beneficiarios (alimenta regla small-N) |
| ¿Desde cuándo existe / qué se ha intentado? | texto | no | contexto e historia |
| Evidencia disponible (informes, actas, fotos) | adjuntos o enlaces | no | repositorio, **no público por defecto** |
| Urgencia + visibilidad deseada | selector | sí | urgencia = priorización; visibilidad = **sugerencia** (decide el validador) |
| ¿La comuna puede aportar algo? | texto | no | contraparte potencial |
| Contacto institucional (correo de la organización) | correo | sí | **PII mínima** (Ley 19.628): nombre y cargo del gestor se capturan, pero no son campo requerido ni identificador primario |

Tiempo objetivo de llenado: ~3 minutos. Lo que el gestor escribe en prosa lo estructura la IA; él solo valida y corrige.

### 5.2 Importación CSV (canal B — borde 2)

- Plantilla única (una fila = una necesidad) con las mismas columnas del formulario.
- Regla de deduplicación: misma comuna + sector + similitud de texto > umbral → se marca como candidata a fusionar, no se ingresa dos veces.
- Todo lo importado entra igual que el formulario: `draft`, con texto original preservado. Nadie re-ingresa nada a mano.

### 5.3 Seremi (canal C — ya existe)

- Observador de solo lectura por el tipo de organización "estado". Ve agregados y fichas autorizadas, nunca datos confidenciales de universidades, empresas o proyectos.

---

## 6. Proceso posterior al ingreso (quién hace qué, estado por estado)

| Estado | Quién actúa | Qué pasa | Plazo sugerido |
|---|---|---|---|
| `draft` | Sistema (IA) | Estructura, clasifica, detecta faltantes; avisa al validador | inmediato |
| `draft` | UNACH-VCM | Revisa, corrige, pide antecedentes al gestor si falta | ≤ 5 días hábiles |
| `structured` | UNACH-VCM | Decide admisibilidad + nivel de visibilidad | en la misma revisión |
| `converted` | Sistema | Crea el desafío con la visibilidad decidida | automático |
| desafío | Red VT | Matching con capacidades declaradas (carreras, asignaturas, académicos) | continuo |
| proyecto | Participantes | Ejecución, evidencias | — |
| evidencia | Sistema | Alimenta indicadores (M10) y repositorio | automático |

---

## 7. Las tres opciones técnicas y la decisión recomendada

| Criterio | A. Formulario propio VT (recomendada) | B. Formulario de terceros (Google/Typeform) + carga | C. Plataforma nueva para comunidades |
|---|---|---|---|
| Tiempo al piloto | ~2 semanas | ~1 semana | meses |
| Privacidad (L. 19.628) | Datos dentro de VT, PII mínima | PII pasa por un tercero fuera de control | — |
| Integración | Nativa: crea `draft` directo | Importación manual/CSV, riesgo de desfase y dedup | Re-hacer todo |
| Costo de mantención | Bajo (mismo producto) | Medio (puente frágil) | Alto (dos productos) |
| Frontera comercial | Cerco Seremi/GORE intacto | Igual | Se diluye |
| **Decisión** | **✅ construir** | ⚠️ aceptable solo como puente temporal para el CSV ya recolectado | ❌ descartada |

**Decisión recomendada: opción A**, permitiendo B únicamente como puente de una semana para el diagnóstico CSV que UNACH ya tiene en mano. La opción C está descartada con la justificación de la sección 1.

---

## 8. Gobernanza: las cuatro reglas que se firman antes de abrir la puerta

1. **Validador del piloto: UNACH-VCM.** Es su licencia y su diagnóstico. La Secretaría Técnica no valida salvo que opere bajo su propio contrato (la plataforma, la operación territorial y los proyectos son tres economías separadas — no se mezclan en el piloto).
2. **Visibilidad por defecto: comuna/ecosistema.** Público solo por decisión explícita del validador. Regla small-N activada: ninguna celda con casos contables se expone.
3. **Acceso Seremi: time-boxed.** Dura lo que dure el piloto y se ofrece formalmente como Licencia Gobierno Regional (48 UF/mes). No es un feature gratuito permanente: es exactamente el producto que el GORE pagaría.
4. **Sin sublicencias.** Gremios u organizaciones no pueden revender ni administrar accesos de terceros.

Estas cuatro reglas van en un **protocolo de piloto de una página**, firmado antes del go-live.

---

## 9. Lo que NO se va a construir (límites explícitos)

- ❌ Un pipeline paralelo de necesidades (se usa la máquina de estados existente).
- ❌ Una app móvil o plataforma comunitaria separada.
- ❌ Un ranking público de comunas (expone políticamente a los gestores).
- ❌ Promesas de analítica más allá de la capacidad actual de M10 (45–65 % en la auditoría 13-10): mapa de calor por comuna/sector, conversión necesidad→desafío→proyecto y detección de brechas multi-comuna sí; nada más exótico.
- ❌ Operación de Secretaría Técnica "de a gratis" dentro del piloto.

---

## 10. Métricas del piloto (30 días)

| Métrica | Meta |
|---|---|
| Comunas con al menos 1–2 necesidades ingresadas | 21 |
| Necesidades procesadas a `structured` en ≤ 5 días hábiles | ≥ 80 % |
| Mapa de capacidades UNACH poblado (carreras/asignaturas declaradas) | 100 % de las unidades participantes |
| Primera ronda de matching con propuestas concretas | ≥ 10 matches presentados |
| Caso de brecha multi-comuna detectada (1 proyecto escalable, n comunas) | ≥ 1 (el argumento de venta a la Seremi/GORE) |

Nota: la meta de capacidades es **doble vía**. Sin ella, el matching hace demo contra un banco vacío y la historia se cae.

---

## 11. Riesgos principales y mitigación

| Riesgo | Mitigación |
|---|---|
| Ingesta de baja calidad / spam | IA detecta faltantes; validador humano obligatorio; estado `archived` existe |
| Datos personales (Ley 19.628) | PII mínima a nivel organización; formulario propio (opción A); nada público por defecto |
| Exposición política / small-N | Visibilidad la decide el validador; regla small-N automática; sin rankings |
| Banco de capacidades vacío | Meta doble de carga en el protocolo; VCM responsable |
| Deriva hacia operación de ST sin contrato | Regla 1 de gobernanza + tres economías |
| Seremi queda gratis para siempre | Regla 3: time-boxed con conversión a Licencia GORE |
| Formulario antes de certificar producción | Entrada en `draft` sin exposición pública de fichas; alcance acotado; revisión de seguridad previa |

---

## 12. Plan de dos semanas

| Días | Acción | Responsable |
|---|---|---|
| 1–3 | Firmar protocolo de piloto (4 reglas) + spec del formulario y del CSV | Gobernanza + VCM |
| 3–8 | Backend: kind "actor territorial", endpoint público de creación en `draft`, endpoint CSV con dedup | Backend |
| 5–10 | Frontend: formulario público (~3 min) + vista de "mis registros y su estado" para el gestor | Frontend |
| 6–10 | IA: sugerencia de estructura sobre el texto libre del draft | IA |
| 11–12 | Prueba en seco con 2 comunas + ajustes | Todos |
| 13–14 | Lanzamiento a 21 comunas + carga CSV del diagnóstico UNACH | VCM |

---

## 13. Decisión solicitada al equipo

1. ☐ **Aprobar el enfoque "extender, no reconstruir":** tres bordes nuevos (formulario público, CSV, kind "actor territorial") sobre el pipeline existente.
2. ☐ **Aprobar la opción técnica A** (formulario propio), con B permitida solo como puente temporal del CSV.
3. ☐ **Aprobar las 4 reglas de gobernanza** y encargar el protocolo de piloto de una página a gobernanza + VCM, con firma previa al go-live.

---

*Anexos de respaldo: análisis tarifario `gobernanza/propuestas/PRICING_ANALISIS_TARIFARIO_2026-10-19.md` (cerco GORE, tres economías); estrategia §4.6/§4.21/§8.2 (roles, tres economías, "paga quien recibe capacidad de gestión").*
