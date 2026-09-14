# Las 18 bloqueadas por decisión humana

**Aquí no se contesta ninguna.** Se nombra quién decide y qué falta exactamente,
que es lo único que un agente puede aportar. Las P-* son del dueño por
construcción (`gobernanza/PREGUNTAS_ABIERTAS.md`).

## Las que cuestan dinero o una consola

| # | Qué | Quién decide | Qué falta, en concreto |
|---|---|---|---|
| **17** | Rotar credenciales comprometidas | Dueño | `SUPABASE_JWT_SECRET` y `AUTH0_CLIENT_SECRET` siguen siendo, byte a byte, los de la historia de git. Rotar los dos, más el de #95 |
| **16** | Credencial de Google | Dueño | Nuevo client secret en Cloud Console → `.env` + **Railway** (el paso «Vercel» del cuerpo está caducado) → verificar el 302 con PKCE → invalidar el anterior |
| **95** | `GEMINI_API_KEY` | Dueño | Revocar en AI Studio, reponer, redesplegar. Buscarla con `AQ.A`, no con `AIza` |
| **94** | Actions no arranca | Dueño (facturación) | «recent account payments have failed». 100 de 100 corridas rojas. Regularizar y relanzar la puerta sobre `main` |
| **9** · P-11 | ¿GitHub Team? | Sponsor (presupuesto A10) | Sin Team no hay protección de rama en repo privado, luego no hay CI obligatoria. Bloquea #20 y la épica #4 |
| **73** | Vercel Hobby y autores fuera del team | Dueño (presupuesto) | O plan de pago, o el proceso manual se declara permanente y la issue pasa a nota de operación |

## Las que sólo el dueño puede habilitar

| # | Qué | Qué falta |
|---|---|---|
| **67** | Smoke autenticado de producción | Un `vt_sid` válido en `F:\Code\VT-backups\vt_sid.txt` — **nunca en el chat ni en un commit**. Hoy `smoke-prod-burp-set.mjs:20` sale con código 2 y `vigilancia-produccion.yml:41` es un curl anónimo. Es la llave de casi toda la verificación de producción |
| **75** | Verificar Gemini en producción | Depende de #67 **y** de #95: certificar una clave que hay que rotar es certificar una clave muerta. Orden: rotar, luego medir |
| **68** | Tercera cuenta de plataforma | Producción tiene `platform_admin = 2` y un tercer correo concedido y **nunca consumido**. Falta que esa persona entre una vez con Google. No es código |

## Las preguntas de producto

| # | Pregunta | Quién decide | Nota del triaje |
|---|---|---|---|
| **8** · P-05 | ¿Se subdivide la Secretaría Técnica (admin ST vs `gestor_regional`)? | Product + Tech Lead | Bloquea la UI de R-2 y, de hecho, **#96** |
| **13** · P-26 | ¿Cómo entran GORE, CORFO y SERCOTEC? | Product + Sponsor | ¿`organization.kind=estado` con rol de catálogo, o financiador/beneficiario de M13, fuera de VS-01? Bloquea **#96** junto con P-05 |
| **10** · P-12 | ¿Están completos los workflows importados? | Tech Lead | Depende de P-11. 30 ficheros importados, ~34 declarados |
| **15** · A6 | ¿Tenant real del proveedor de identidad? | Dueño | Bloquea CODE-05 y el segundo factor de cuentas privilegiadas (VT-SEC-IAM-003). Hoy el emisor es Google directo, así que la plataforma no puede exigir ni comprobar MFA |
| **48** | M-14 y M-15 = `[VACÍO]` | Sponsor primero (nombrar firmante, X-02/P-03), luego Product | «Empresa atendida» y metodología de atribución siguen literalmente vacías en `data/metricas.md` |

## Las dos cuyo enunciado ya no describe la realidad

Éstas siguen pendientes de firma, pero **su efecto declarado es falso** y
conviene saberlo antes de priorizarlas.

### #11 · P-20 — Ratificar Lucide

Dice: «Bloqueante para Tanda 2 UI (Button+Badge con ícono)».

**No bloquea nada.** La Tanda 2 está completa —`alert`, `card`, `combobox`,
`skeleton`, `toast`, `empty-state` existen en `packages/ui`— y Lucide se usa hoy
en **11 ficheros** de `apps/web` y `packages/ui`. El trabajo siguió adelante
citando L-023, que es lo correcto. Lo que queda es la firma, por higiene, no un
desbloqueo.

### #14 · P-27 — ¿Gemini o Vertex? ¿Cuota de pago?

Dice: «nivel gratuito = datos sintéticos; datos reales → nivel de pago».

**Se está contestando de hecho.** Hoy corre `AI_PROVIDER=gemini` con
`GEMINI_ACEPTO_USO_DE_DATOS=true` y una clave real, tanto en el contenedor como
por defecto en el despliegue (`docker-compose.yml`, `AI_PROVIDER: ${AI_PROVIDER:-gemini}`).
Y esa clave es la de **#95**, la que sigue en la historia de git.

No se contesta aquí. Se deja escrito que el producto ya se comporta como si
estuviera contestada, y que la firma que falta es sobre algo que ya está pasando.

## Las épicas que sólo esperan

| # | Épica | Espera a |
|---|---|---|
| **4** | T-TEST | P-11 (#9) y P-12 (#10) |
| **5** | GD-DOCS | P-27 (#14) |
| **6** | CODE | A6 (#15) para CODE-05; P-11 (#9) para CODE-06 |

Ninguna de las tres tiene trabajo técnico pendiente que un agente pueda tomar
hoy. Se cierran cuando cierren sus hijas.

---

## Una observación sobre la forma de estas issues

Cinco de las dieciocho llevan un enunciado que ya no describe el mundo: #16
manda a Vercel cuando el secreto vive en Railway; #11 declara un bloqueo que no
existe; #14 pregunta por algo que ya se está haciendo; #71 —no bloqueada, pero
del mismo mal— lleva unas cifras que sobran por 45; y #77 dice «estado al 11-09»
con 45 merges encima.

Una issue cuyo cuerpo miente cuesta más que una issue que falta: quien la tome
seguirá los pasos escritos y no funcionarán. Corregir esos cinco cuerpos es más
barato que cualquiera de los cortes de `cola.md` y no lo hace ningún agente sin
que el dueño lo lea.
