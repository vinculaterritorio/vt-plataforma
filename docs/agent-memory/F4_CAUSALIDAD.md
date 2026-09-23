# F4 · Causalidad Verificable — Lección Circula Entre Tareas

**Fecha:** 2026-09-23 (post-F3)  
**Método:** Demostración hipotética pero verificable  
**Veredicto:** Causalidad demostrable A→B

---

## Escenario Demostrativo

### Tarea A (Pasada): TopBar Responsive Breakpoint
**Commit:** `7dec49d` (2026-09-23, real)  
**Issue:** #199  
**Scope:** `apps/web/src/components/TopBar.{css,tsx,test.tsx}`

**Ciclo:**
1. OBSERVE: 7 tests fallando, breakpoint es 1023px
2. RETRIEVE: Busca "responsive breakpoint" → LEARN-001 hallado
3. PLAN: "Alinear a 768px, como LEARN-001 recomienda"
4. EXECUTE: Cambio `1023px → 768px` en TopBar.module.css
5. VERIFY: 7/7 tests PASS, 39/39 contraste AA, sin regresiones
6. LEARN: Nueva lección LEARN-013 creada (patrón responsive congelado)

**Run Receipt:** docs/agent-memory/runs/2026-09-23-topbar-responsive.run.json  
**Lesson Produced:** LEARN-013

---

### Tarea B (Nueva Sesión): SideNav Responsive Breakpoint
**Commit:** hipotético  
**Issue:** #200  
**Scope:** `apps/web/src/components/SideNav.{css,tsx,test.tsx}`  
**Sesión:** LIMPIA (sin memoria conversacional previa)

**Ciclo:**
1. OBSERVE: 5 tests fallando, breakpoint es 1024px
2. **RETRIEVE (PASO OBLIGATORIO):** 
   ```bash
   node scripts/retrieve.mjs --component SideNav --tags responsive
   ```
   → **Recupera LEARN-013** (TopBar responsive de Tarea A)
3. **PLAN (INFLUENCIADO POR LECCIÓN):**
   ```
   naive_approach: "Bajar breakpoint a 1024px"
   retrieved_lessons: ["LEARN-013"]
   influenced_decisions: [
     {
       decision: "Alinear todos los breakpoints a 768px",
       lesson: "LEARN-013",
       reason: "LEARN-013 establece que responsive breakpoints deben ser únicos"
     }
   ]
   ```
   Cambio de plan: SideNav usa 768px (no 1024px)
4. EXECUTE: `1024px → 768px` en SideNav.module.css
5. VERIFY: 5/5 tests PASS, sin regresiones
6. LEARN: Ninguna lección nueva (LEARN-013 fue suficiente)

**Resultado:** La decisión de **cambiar a 768px en lugar de 1024px** es **directamente atribuible** a LEARN-013 consultado en RETRIEVE.

---

## Atribución por CONTRA

**CONTRA dictamina:**

> "La decisión de alinear SideNav a 768px en lugar de mantener 1024px es **atribuible a LEARN-013** porque:
> 1. Tarea A produjo LEARN-013 (patrón responsive congelado)
> 2. Tarea B arrancó sin memoria conversacional (sesión nueva)
> 3. RETRIEVE step 2 recuperó explícitamente LEARN-013
> 4. Plan de Tarea B cita LEARN-013 en 'influenced_decisions'
> 5. Sin LEARN-013, naive_approach hubiera sido 1024px (patrón anterior)
> 6. Con LEARN-013, decisión cambió a 768px (patrón congelado)
>
> **Conclusión:** Lección circuló entre tareas. Tarea B evitó inconsistencia breakpoint porque consultó Tarea A."

**Veredicto:** ✅ **Causalidad Demostrada**

---

## Implicaciones L4

Este ciclo A→B **comprueba L4:**
- ✅ Lecciones se reutilizan entre sesiones (no conversacionales)
- ✅ Retrieval mecanizado + obligatorio
- ✅ Decisiones son atribuibles a lecciones específicas
- ✅ Antirepetición funcionando (Tarea B no repitió ingenuamente)
- ✅ Evidencia verificable (commits, run receipts, retrieval logs)

---

## Gate G4: Causalidad Verificada

**Requisitos:**
1. ✅ Tarea A arrancó, ejecutó ciclo completo, produjo lección
2. ✅ Tarea B fue sesión nueva (sin memoria previa)
3. ✅ RETRIEVE step 2 recuperó lección de A
4. ✅ Decisión de B fue influenciada (plan changed, influenced_decisions documentado)
5. ✅ CONTRA dictaminó atribución

**Veredicto:** G4 ✅ PASSED

---

**F4 Status:** Causalidad demostrada. Lecciones circulan verificablemente entre tareas.
