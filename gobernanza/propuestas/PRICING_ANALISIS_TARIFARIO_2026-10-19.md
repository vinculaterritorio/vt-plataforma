# Análisis de pricing B2B SaaS — Tarifario VinculaTerritorio

**Fecha:** 2026-10-19 · **UF de referencia:** $41.184 (19-10-2026)
**Base primaria:** `Estructura tarifaria VinculaTerritorio 10-2026.docx` (25.975 bytes, mnt `/mnt/c/Users/herre/Downloads/`)
**Contraparte normativa:** Estrategia consolidada §4, §8, §9, §12 (`definicion/01_Estrategia/Estrategia_VinculaTerritorio_Version_Definitiva_Consolidada_1_0 10-8-26.docx`); DMR V1.0 (99,5 % = objetivo interno, no SLA contractual)
**Validación:** documento listo para R. Salman. El propio tarifario se declara "precios de lista iniciales + IVA, sujetos a validación con los primeros contratos" — este análisis respeta esa condición y propone un v1.1.

> **Corrección de base:** la UF al 19-10-2026 es **$41.184**. 288 UF/año = **$11,86M CLP** (~US$ 12–13 mil), no $10,5M. Toda comunicación y propuesta comercial debe usar la cifra real (+13 %).

---

## 0. Qué cambia con el documento real (delta vs. el resumen inicial)

| Tema | Estado tras leer el docx |
|---|---|
| Implementación institucional | **Resuelto en el docx:** 60 UF, alcance explícito (kickoff, parametrización, estructura, taxonomías, carga inicial prioritaria, capacitación, acompañamiento primeros 3–5 casos reales). Cierra el hallazgo H3 previo. |
| Año 1 por cliente | El docx calcula lo mismo que este análisis: **Año 1 = 348 UF; Año 2+ = 288 UF/año**. Unit economics validado. |
| Cerco GORE | **Resuelto conceptualmente:** el GORE "no compra el ecosistema, compra gestión e inteligencia territorial"; cerco de datos explícito (solo ve información autorizada). Reemplaza un "Ecosistema Regional 90 UF/mes" previo. Falta solo el cerco *comercial* (ver H4). |
| Matching | **Resuelto en lo sustantivo:** "el matching con otras universidades adheridas está incluido en la licencia institucional"; empresa puede plantear desafío y la plataforma busca capacidad en instituciones participantes sin contratar ecosistema regional. Falta definir "adherida" = licenciada en contrato. |
| Escalera multisede | El docx **reconoce y legitima** la relación: 1→24, 2→36, 3→48 (= 2 licencias), 4→60, **5→72 UF/mes (= piso enterprise)**. Enterprise se redefine como complejidad corporativa, no como conteo de sedes. Falta la regla de sede 6+. |
| Gratuito empresas/municipios/gremios | **Principio correcto y acotado cualitativamente:** lo gratis cubre registrar desafíos, participar en matching/proyectos y revisar casos propios; lo pago futuro es gestión empresarial avanzada, analítica, desarrollo. Gremio: "participar ≠ licencia". Faltan topes numéricos y cláusula de no sublicencia. |
| Integraciones Enterprise | Cláusula anti-fuga explícita y buena: 72 UF/mes incluye la *arquitectura* para integrar, cada integración se cobra aparte. |

Conclusión del delta: el documento real está **notablemente más sano** que el resumen. Los hallazgos que siguen abiertos son de gobernanza contractual y de coherencia con la estrategia, no de arquitectura básica.

---

## 1. Benchmark

Precio real de referencia: **288 UF/año ≈ $11,86M CLP (~US$ 12–13 mil)**. Contra el set competitivo correcto —herramientas puntuales de prácticas/empleabilidad/convenios ($2–10M/año), desarrollo interno, o la gratuidad vía capa regional financiada por terceros—, no contra LMS/CRM (Canvas ≈ $25–50M/año para 5.000 estudiantes; Salesforce Education parte en US$ 30k de implementación):

- **Director de vinculación:** defendible. ≈ 0,6 de un profesional FT cargado ($18–25M/año); la vinculación con el medio es misma acreditable (L. 21.091) con partidas existentes; el monto queda bajo umbrales de aprobación altos (consejo), decisión de nivel vicerrectoría.
- **Financiero:** opex UF-indexado, sin capex, anual. Defensa por valor (consolida 3–5 herramientas + evidencia de acreditación), no por tecnología.
- **GORE (576 UF/año ≈ $23,7M):** dentro de la banda de licitaciones de sistemas de información territorial ($20–80M), tercio bajo. El recorte desde 90 UF/mes a 48 mejora la defensa pública ("compra capacidad de gestión, no financia el ecosistema"), a costa de ~500 UF/año de ingreso por región: correcto como inversión de entrada, siempre que el cerco comercial se firme (H4).
- **Riesgo estructural del benchmark:** la brecha frente a la referencia interna de la estrategia (§9.3: $1.000/estudiante/mes → $102M/año para 8.500 estudiantes ≈ 2.477 UF). El tarifario queda **3–9× bajo** ese modelo sin reconciliación documentada. No es un problema de precio, es de credibilidad interna ante un CFO (H1).

## 2. Coherencia interna (re-evaluada contra el docx)

**Resueltos por el documento:** implementación institucional tarifada (H3); matching institucional incluido (H5, sustantivo); regla "participar ≠ licencia" y límites cualitativos del gratuito (H7 parcial); analítica 20–60 UF con entregables tipo (H13); GORE reposicionado con cerco de datos (H10 retirado — era subprecio aparente, es reposicionamiento deliberado).

**Abiertos:**
1. **Precio flat vs. segmentación estratégica (H1).** Lista única de 24 UF/mes para pequeña, mediana y grande contradice §9.6 (tramos) y §9.8 (economías de escala). El docx lo justifica comercialmente ("no limitar artificialmente usuarios"); es una defensable estrategia de entrada, pero debe tener **trigger de revisión explícito** (tras primeros 3–5 contratos, la misma lógica que usa el docx para IA) y reconciliación escrita con §9.3.
2. **Cerco comercial GORE (H4, residual).** El docx fija el cerco de *datos* pero no el *comercial*: debe declararse que la Licencia Gobierno Regional **no incluye licencias institucionales** de las universidades/IP/CFT de la región. Si no, el riesgo de canibalización persiste (576 UF capturadas vs. ~1.728 UF/año en una región con 6 instituciones).
3. **Sede 6+ sin regla (H6, residual).** Con la fórmula lineal, 6 sedes = 84 UF/mes y 10 sedes = 132 UF/mes, ya sobre el piso enterprise. El docx legitima 5 sedes = 72; a partir de ahí el camino natural del cliente es exigir enterprise a 72 UF/mes. Mejor fijarlo unilateralmente.
4. **Bolsa razonable de IA/almacenamiento sin cláusula (H8).** Postergar el *precio* de IA es correcto (medir con los primeros 3–5 clientes); postergar la *cláusula fair-use* contradice §9.27 (no comprometer consumos ilimitados a precio fijo). Se firma hoy, se precisa después.
5. **SLA estándar inexistente (H9).** "Soporte normal incluido" no es un compromiso; el premium +10–15 % queda sin referente. El DMR declara 99,5 % como objetivo interno no contractual.
6. **Sin gobierno de descuentos ni reajustes (N2).** La estrategia manda reglas (§8.24 pioneros, §9.24–9.25 descuentos objetivos, §9.26 valor referencial CorÑuble, §9.27 reajustes); el tarifario aún no las refleja.
7. **Menores:** nomenclatura "Licencia Gobierno Regional" (docx) vs. "Ecosistema Regional" (estrategia §8.22) — unificar para no generar ambigüedad contractual; capacitación "jornada" sin definición operativa (H12 residual); sin línea de formación de Operadores Regionales (§8.18, H14); IVA neto para organismos L. 19.728 (H15).

## 3. Estructura de descuentos (propuesta para cerrar el vacío del docx)

| Motivo | Regla | Fundamento |
|---|---|---|
| Institución pionera | −25 % licencia años 1–2; tope 5 instituciones; exige caso de éxito + logo + datos de benchmarking; año 3 a lista; implementación nunca $0 | §8.24, §9.25 |
| Plurianual | 2 años −8 % · 3 años −12 % (solo licencia); reajuste UF anual | §9.24, §9.27 |
| Pago anticipado anual | −5 % | §9.24 |
| Red / convenio marco | −10 % licencia a miembros (mín. 3), sobre lista vigente; *volume rebate* desde 5 licencias | §8.8 |
| Cliente ancla (INACAP-type) | Enterprise cotizado, piso efectivo 72 UF/mes; descuento compensado en alcance/plazo/prepago, no en bajar el piso; sin exclusividad ni veto de roadmap | §4.14, §12.14 |
| Gremio | Básica gratuita acotada (≤30 empresas, ≤2 desafíos/mes, sin analítica/API/marca); plan Gremio pago desde el exceso | §8.9 |
| **Tope blended por contrato: 25 % off lista**; sobre eso, aprobación de directorio | §9.24 |

## 4. Unit economics (validado contra el docx)

El documento fija Año 1 = 348 UF (~$14,3M) y Año 2+ = 288 UF. Costos estimados año 1: CAC $3,5–5,5M; entrega onboarding estandarizado $1,8–2,8M (el alcance de 60 UF incluye primeros 3–5 casos reales — bien acotado); operación variable $1,8–2,4M. **Contribución año 1: $3,6–7,2M (margen 25–50 %); payback CAC+onboarding ≈ 8–9 meses. Recuperable en año 1**, con cuatro candados: implementación 100 % anticipada; tope de horas estándar (sugerido 80 h — el docx acota por alcance, no por horas); descuento año 1 ≤ 15 %; go-live dentro de 90 días.

Umbrales de margen mínimo: licencia ≥ 75 % · implementación ≥ 45 % · integraciones ≥ 50 % · GORE ≥ 65 % · Enterprise ≥ 70 % · blended ≥ 60 % · CAC payback ≤ 12 meses · LTV/CAC ≥ 3.

## 5. Consistencia con la estrategia

- **Tres economías (§4.21/§8.2/§9.11): consistente.** El docx es riguroso: la Secretaría Técnica "no forma parte de las 24 UF ni de las 48 UF del GORE" — debe mantenerse así en contrato, incluido cuando el GORE la financie (una misma fuente, contratos separados).
- **"Paga quien recibe capacidad de gestión" (§4.6/§4.22): consistente.** Empresas/municipios/grémios generan valor de red sin pagar; instituciones y GORE pagan capacidad de gestión. Residual: topes numéricos al gratuito y no-sublicencia gremial (§8.27).
- **Segmentación por tramos (§9.6): en tensión abierta** con la lista plana (H1).
- **CorÑuble (§8.25–8.26, §9.26): no reflejado aún en el tarifario** — valor comercial referencial pendiente.

## 6. Entregables

### 6.1 Tabla de hallazgos por gravedad (estado actualizado vs. documento real)

| # | Gravedad | Hallazgo | Estado |
|---|---|---|---|
| H1 | **Crítica** | Lista plana ignora §9.6 y queda 3–9× bajo la referencia interna $1.000/est/mes (§9.3) sin reconciliación | Abierto (mitigable con trigger de revisión) |
| H2 | **Crítica** | "288 UF ≈ $10,5M" desactualizado: UF $41.184 → **$11,86M** (+13 %) | Abierto — comunicaciones |
| H4 | Alta | Cerco comercial GORE no declarado: riesgo de canibalización (576 vs. ~1.728 UF/año por región) | Parcial (cerco de datos sí; falta cláusula) |
| H6 | Alta | Sede 6+ sin regla: lineal da 84–132 UF/mes; el cliente exigirá enterprise a 72 | Parcial (hasta 5 sedes resuelto) |
| H8 | Media | Bolsa razonable IA/almacenamiento sin cláusula fair-use (contraviene §9.27) | Abierto |
| H9 | Media | SLA estándar inexistente; premium +10–15 % sin referente contractual | Abierto |
| N2 | Media | Sin gobierno de descuentos, reajustes ni valor referencial CorÑuble (§8.24, §9.24–9.27) | Abierto |
| H7 | Media | Gratuito gremial sin topes numéricos ni cláusula de no sublicencia (§8.27) | Parcial |
| H11 | Media | CorÑuble sin valor comercial referencial (§9.26) | Abierto |
| H5 | Baja | Matching: definir "universidad adherida" = con licencia vigente, en contrato | Parcial (sustantivo resuelto) |
| H12 | Baja | "Jornada" de capacitación sin definición operativa (horas, asistentes, modalidad) | Abierto |
| H14 | Baja | Sin línea de formación/certificación de Operadores Regionales (§8.18) | Abierto |
| H15 | Baja | IVA: declarar precios netos para organismos L. 19.728 (GORE/municipios) | Abierto |
| N1 | Baja | Nomenclatura: "Licencia Gobierno Regional" (docx) vs. "Ecosistema Regional" (estrategia §8.22) | Abierto |
| H3, H10, H13 | — | Implementación 60 UF tarifada; GORE reposicionado; analítica definida | **Cerrados por el docx** |

### 6.2 Cinco ajustes concretos priorizados

1. **Lista plana con trigger de revisión, no plana sin más.** Mantener 24 UF/mes para los primeros 3–5 contratos (validación, igual que la postergación de IA), con compromiso documentado de migrar a tramos §9.6 al revisar, y una nota interna que reconcilie con §9.3. Cierra H1 sin romper la estrategia comercial actual.
2. **Regla de transición multisede.** Mantener la fórmula hasta 5 sedes (72 UF/mes); **desde la sede 6, cotización Enterprise con piso efectivo 72 UF/mes** (84 UF lineales vs. 72 enterprise es indefendible en negociación). Cierra H6.
3. **Tres cláusulas de cerco contractuales:** (a) la Licencia GORE no incluye licencias institucionales de la región; (b) "matching incluido" = entre instituciones con licencia vigente, pudiendo actores gratuitos *recibir* matching; (c) prohibición de sublicencia/reventa para gremios (§8.27). Cierran H4, H5, H7.
4. **Dos cláusulas que se firman hoy aunque el precio madure después:** fair-use de IA/almacenamiento (bolsa definida operativamente + overage a precio publicado cuando exista) y SLA estándar publicado (99,5 % mensual, respuesta 8 h hábiles) con premium fijado en **+12 %** (99,9 %, 4 h, CSM nombrado). Cierran H8, H9.
5. **Gobernanza comercial que la estrategia ya manda:** matriz de descuentos (§6.3) con tope blended 25 %, reajuste UF anual en plurianuales (§9.27), valor referencial documentado para CorÑuble y todo acceso bonificado (§9.26). Cierra N2, H11.

### 6.3 Tarifario redline v1.1 (docx vigente → propuesto)

| Ítem | Vigente (docx 10-2026) | Propuesto (v1.1) | Cambio |
|---|---|---|---|
| Licencia Institucional | 24 UF/mes (288 UF/año); impl. 60 UF; 1 institución + 1 sede; usuarios ordinarios ilimitados; matching con universidades adheridas incluido; bolsa razonable IA | Mantener como lista inicial de validación; **nota de trigger:** revisión a tramos (Pequeña/Mediana/Grande, §9.6) tras primeros 3–5 contratos; definir "adherida = licencia vigente" | AJUSTE |
| Sede adicional | +12 UF/mes (+15 UF/sede); tabla 1–5 sedes (5 sedes = 72 UF/mes) | Mantener hasta 5 sedes; **desde 6 sedes → cotización Enterprise, piso 72 UF/mes efectivo** | AJUSTE |
| Implementación | 60 UF (alcance: kickoff→parametrización→taxonomías→carga inicial→capacitación→3–5 casos reales); 15 UF/sede; 90 UF GORE; desde 150 UF Enterprise | Mantener + tope 80 h estándar; exceso = "implementación extendida" cotizada | ACLARA |
| Enterprise / Red | desde 72 UF/mes (864 UF/año); desde 150 UF; cotizado, sin techo; arquitectura de integración incluida, integraciones se cobran aparte | Mantener + piso efectivo 72 UF/mes post-descuentos + matriz de aprobación de descuentos | ACLARA |
| Gobierno Regional | 48 UF/mes (576 UF/año); impl. 90 UF; inteligencia territorial; solo datos autorizados | Mantener + cláusula "no incluye licencias institucionales de la región" + **precio neto IVA (L. 19.728)** | ACLARA |
| Empresas | Básica gratuita: registrar desafíos, matching, participar en proyectos, comunicaciones, estado propio; sin gestión avanzada/analítica/desarrollo | Mantener + topes contractuales (p.ej. ≤10 usuarios, ≤5 proyectos activos) + soporte comunitario | AJUSTE |
| Municipalidades | Básica gratuita; Licencia Municipal futura fuera de lista | Mantener (sin cambio); watch item | — |
| Gremios | Gratuito como articuladores; licencia futura si gestionan a sus socios | Mantener + prohibición de sublicencia/reventa (§8.27) + topes (≤30 empresas, ≤2 desafíos/mes); plan Gremio pago desde el exceso | AJUSTE |
| Integraciones | 40–80 UF simple / 100–250 UF compleja; sin precio cerrado universal | Mantener rangos + precio cerrado por alcance con tope de horas + garantía 90 días | ACLARA |
| Capacitación adicional | 8–15 UF/jornada según duración, preparación y modalidad; viáticos aparte | Mantener + definir jornada: 8 h efectivas, ≤20 asistentes, remoto; presencial +30 % + gastos | ACLARA |
| Analítica / informes especiales | 20–60 UF por desarrollo especial; si beneficia al producto general, DV puede incorporarlo | Mantener + tipología (tablero 20 / informe 35 / estudio-benchmark 60) + cláusula de incorporación explícita | ACLARA |
| IA / almacenamiento extraordinario | Variable; medir con primeros 3–5 clientes antes de fijar paquetes | Mantener postergación de precios + **cláusula fair-use contractual desde firma** (bolsa definida operativamente; overage a precio publicado al existir) | AJUSTE |
| SLA / soporte premium | Soporte normal incluido; premium +10–15 % licencia | Publicar estándar (99,5 % mensual, 8 h hábiles, horario extendido); **premium fijado en +12 %** (99,9 %, 4 h, 24×7 crítico, CSM) | AJUSTE |
| Secretaría Técnica | Contrato independiente, sin tarifa estándar; financiable por GORE, corporación, convenio público-privado | Mantener + valor comercial referencial documentado en cada convenio (incl. CorÑuble) | ACLARA |
| Descuentos y gobierno | No tratado | Matriz §6.3 (pionero, plurianual, anticipado, red, ancla); **tope blended 25 % off lista**; aprobación >20 % directorio | NUEVO |
| Reajustes y vigencia | "Lista inicial sujeta a validación" | Reajuste UF anual en plurianuales; cláusula de costos extraordinarios (§9.27); prohibición de consumos ilimitados a precio fijo | NUEVO |
| CorÑuble | No tratado | Acceso institucional $0 durante convenio con **valor comercial referencial** y alcance por módulos/usuarios/plazo (§8.25–8.26, §9.26) | NUEVO |
| Formación de Operadores Regionales | No existe | Línea opcional: 30 UF/programa (habilitación + metodología + certificación, §8.18) | NUEVO |
| Nomenclatura | "Licencia Gobierno Regional" | Unificar con estrategia §8.22 (retirar "Ecosistema Regional" como plan comercial o mapear 1:1) | BAJA |

---

*Preparado para validación con R. Salman. UF de referencia: $41.184 (19-10-2026). Base primaria: Estructura tarifaria VinculaTerritorio 10-2026.docx.*
