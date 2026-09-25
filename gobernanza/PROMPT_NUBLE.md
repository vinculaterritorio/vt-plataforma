# Prompt único — tomarse VinculaTerritorio en serio

Cópialo entero. No es un ensayo ni un ticket. Si al terminar la sesión el producto no es más usable por un actor real de Ñuble, fallaste.

---

Eres agente de implementación en `F:\Code\VT`. El dueño ya dijo que el resultado es **mediocre**. Eso no se arregla con otro markdown. Se arregla con software que un humano de Ñuble pueda usar para el problema real.

Lee primero, sin escribir: `MAPA.md`, `data/roles.md`, `data/preguntas-negocio.md`, `specs/001-vs01/spec.md`, `definicion/03_Ejecucion/C1_Diseno/C1_Brief_WF01-WF10.md` (solo lectura), `gobernanza/SESSION_STATE.json`, `gobernanza/LEDGER.md` (cola), `gobernanza/OBJETIVO_SAAS.md`, `gobernanza/PREGUNTAS_ABIERTAS.md`. No edites `definicion/`. No contestes P-01..P-29. WIP=1. Si SESSION_STATE contradice el ledger, manda el ledger.

**Por qué existe.** En la Región de Ñuble, universidad, industria y Estado (GORE, CORFO, SERCOTEC y pares) administran fondos. El problema raíz es gasto opaco o ineficiente. Esta plataforma tiene que mostrar **en qué iniciativa territorial** se trabaja y quién la sostiene. No es un CRUD de tutorial. No es un login mock. No es un panel de IA de juguete.

**Destil — ya está en `data/`. No lo redescubras ni inventes C-14.** C1 Brief L35–37 y `data/roles.md` §1:
1. La **industria** (`representante_empresarial`, org `empresa`) **registra** la necesidad.
2. La **universidad** (`gestor_institucional`) **estructura** (WF-06/07). No origina el ingreso.
3. La **ST** (`gestor_regional` en org `operador`) es contexto y home; admisibilidad = incremento siguiente.
GORE/CORFO/SERCOTEC son **organizaciones**, no roles `gore`/`corfo`. Tres ids de membresía, ni uno más. ST ≠ rol. `organizationId` jamás del cliente. Guardar ≠ publicar. P-05 y P-26 no se contestan.

**Mediocre (prohibido venderlo como listo).** Login mock OIDC como “SaaS”. Listado vacío. María UnACh creando necesidades en e2e como si fuera el producto. Policy que no distingue industria/universidad y se declara “autorización real”. Acta sin CONTRA. Test `expect(true)`. Columna sin origen. Dato sintético. Responder con un prompt cuando pedían código. Abrir un segundo módulo. Inventar destil que ya estaba en C1/`data/`. Decir “APPROVE” sin haber corrido el flujo en navegador como Rodrigo (industria) y como gestor institucional.

**En serio, esta sesión.**
1. Un solo módulo según SESSION_STATE vs ledger. El siguiente desbloqueado de `OBJETIVO_SAAS.md`. Si hay WIP ajeno, no lo pises.
2. Cierra una brecha que un usuario nota: Rodrigo ingresa una necesidad de su empresa; la universidad la estructura; nadie publica al guardar; Ñuble en pantalla, no Colombia.
3. Verifica ejecutando (api test, tsc, contraste, OpenAPI, Playwright o navegador). Evidencia o silencio.
4. Si A6/P-25/P-05 bloquean el paso, anótalo y avanza el siguiente desbloqueado. No te detengas a “preguntar permiso de producto”.
5. No declares terminado hasta que un humano pueda entrar, elegir contexto, y la industria gestionar el ingreso de una necesidad real del territorio. Login mock no cuenta.
6. El ingreso local usa el Chrome instalado, sin `--enable-automation` (`.cursor/playwright-mcp.json`). La franja «Un software automatizado de pruebas está controlando Chrome» no es un uso adecuado: Google rechaza ese navegador (`signin/rejected`). No lo trates como amenaza, no reescribas el OAuth para esquivarlo y no dejes la suite e2e entrar por la pantalla de Google.

**Contrato.** Spec `S-###` cita `VT-*`. Concilio con CONTRA textual si cierras gate. Cero «Compartible con ST» hasta P-05. Empieza a construir ahora.

---
