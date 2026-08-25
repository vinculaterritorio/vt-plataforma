# A4 — Digital Ventures controla la GitHub Organization · Requisitos y verificación

**Condición del checklist:** A4, Gate de Gobernanza — `GOBERNANZA_GO-TO-CODE_Checklist.md`
**Evidencia que exige el checklist:** «Org creada; admins DV; ningún activo en cuenta personal (E1-WP01)»
**Regla dura que la origina:** E1-WP01 · riesgo RA-01 (Registro Día 0 §4) · decisión pendiente P-02
**Owner:** Sponsor/Legal · **Estado:** 🔴 Pendiente — verificado el 2026-08-25 que **no existe Organization**: lo reportado es una cuenta personal (§1 bis)
**Abierto el:** 2026-08-25, al reportarse la existencia de una cuenta de GitHub
**Naturaleza de este documento:** material de trabajo (DA-03). Enumera lo que el gate exige acreditar y deja el registro donde se anota la evidencia. Mientras el registro de §4 tenga campos pendientes, A4 permanece 🔴.

---

## 1. Una cuenta de GitHub no cierra A4

A4 no dice «existe una cuenta»; dice **«Digital Ventures controla la GitHub Organization»**. Son tres afirmaciones distintas y el gate exige las tres:

1. Existe una **Organization**, no un repositorio colgando de una cuenta de usuario.
2. Sus **administradores son Digital Ventures**, no una persona a título propio.
3. **Ningún activo del proyecto vive en una cuenta personal** (E1-WP01).

La distinción no es formalista. GitHub no permite organizaciones sin dueño: toda Org se crea *desde* una cuenta de usuario, que queda como primer *owner*. La cuenta, por tanto, es el vehículo necesario para constituir la Org — es el punto de partida, no la evidencia de cierre. Tener cuenta habilita el paso siguiente; no lo sustituye.

**Que la cuenta sea personal no descalifica por sí solo**, pero obliga a remediar antes de cerrar: la titularidad efectiva se mide por quién administra la Org, bajo qué facturación y con qué identidades. Si la Org se constituye desde una cuenta personal y esa cuenta permanece como único *owner*, el activo crítico del proyecto queda sujeto a una persona natural — exactamente el riesgo RA-01, y una contradicción con la condición A8 (R7), que prohíbe al tercero crear nada en cuentas propias mientras DV hace lo mismo.

---

## 1 bis. Estado verificado el 2026-08-25

Comprobado contra la API pública de GitHub y contra el equipo local, sin credenciales.

**Corrección respecto de la primera lectura.** La cuenta del proyecto es **`vinculaterritorio`**, confirmada por el Sponsor. `mikhailjsb` —deducida de los remotos locales— es una cuenta personal previa, ajena al proyecto; queda anotada porque es la identidad git configurada en el equipo (G8).

| Comprobación | Resultado | Fuente |
|---|---|---|
| Cuenta del proyecto | **`vinculaterritorio`** | Confirmada por el Sponsor el 2026-08-25 |
| Tipo | **`User`** — cuenta personal, **no** Organization | `GET /users/vinculaterritorio` → `"type": "User"` |
| Creada el | 2026-08-20 · sin repositorios públicos · sin `company` ni `email` público | ídem |
| Cuenta personal previa en el equipo | `mikhailjsb` (`type: User`, 2024-04-19). Sus 3 repos públicos son ajenos al proyecto | `GET /users/mikhailjsb/repos` |
| Identidad git del equipo | `Mikhail Salman Baddour` · correo Gmail personal | `git config --global` |
| `~/Desktop/vinculaterritorio-repo/` | **no es repositorio git**: nunca hubo `git init` ni push | Inspección local |
| GitHub CLI | no instalado | `which gh` |

**Lectura.** Lo que existe es el **vehículo** (G1 pendiente), no la condición. A4 sigue 🔴: sin Organization no hay administradores DV que verificar ni facturación que acreditar.

**Lo que sí queda acreditado es la disciplina de E1-WP01:** ningún activo de VinculaTerritorio vive en cuenta personal alguna — el esqueleto sigue siendo carpeta local sin git, y la cuenta `vinculaterritorio` no tiene repositorios. RA-01 no se ha materializado, y ése es el estado que hay que preservar al constituir la Org.

**Alcance.** Sin autenticar, la API sólo expone membresías y repositorios **públicos**. Una Org de membresía privada no aparecería. Para descartarlo: `gh auth login` con la cuenta y `gh api user/orgs`.

---

## 1 ter. Decisión de nombre — `dv-cl` (2026-08-25)

Disponibilidad verificada contra la API el 2026-08-25 (404 = libre):

| Candidato | Estado |
|---|---|
| `digital-ventures` | **OCUPADO** — Organization de *Digital Ventures Company Limited*, empresa ajena |
| `digitalventures` | **OCUPADO** — Organization ajena homónima |
| `vinculaterritorio` | **OCUPADO** — por la propia cuenta de usuario del proyecto |
| `dv-cl` · `digital-ventures-cl` · `digital-ventures-chile` · `digitalventurescl` | libres |

**Decisión del Sponsor: `dv-cl`.** Nombra a la empresa y no al producto, que es lo que A4 exige: la Org debe alojar también lo que venga después de VinculaTerritorio. Es breve, y la brevedad se cobra a diario en remotos git y en la política de confianza WIF (`repo:dv-cl/vinculaterritorio`). El sufijo `-cl` resuelve la colisión con la Digital Ventures homónima.

**El nombre del producto vive en el repositorio, no en la Org:** `dv-cl/vinculaterritorio`. No hay colisión con la cuenta de usuario `vinculaterritorio` — son espacios de nombres distintos.

**No convertir la cuenta `vinculaterritorio` en Organization.** GitHub ofrece esa conversión, es irreversible y consumiría la cuenta que necesitamos como identidad *owner*.

---

## 2. Requisitos verificables

Ocho condiciones. Cada una se acredita con un dato observable, no con una declaración.

| # | Condición | Qué exige el gate | Cómo se verifica |
|---|---|---|---|
| G1 | **Organización constituida** | Existe una GitHub Organization para el proyecto. El código no vive bajo `github.com/<usuario>/…` | `gh api orgs/<org>` responde; el repositorio se crea como `<org>/vinculaterritorio` |
| G2 | **Identidad de la cuenta creadora** | La cuenta que crea y administra la Org es una identidad institucional de DV (correo corporativo), no una cuenta personal | Correo de la cuenta *owner* y del contacto de la Org, ambos en dominio DV |
| G3 | **Al menos dos owners DV** | Un solo administrador es un punto único de falla: baja, olvido de credenciales o pérdida del 2FA dejan el activo huérfano | `gh api "orgs/<org>/members?role=admin"` devuelve ≥ 2 identidades DV |
| G4 | **Facturación bajo DV** | Medio de pago y correo de facturación de Digital Ventures. No reembolso a una persona | Pantalla de *Billing and plans* de la Org; enlaza con **A10** |
| G5 | **Plan GitHub Team o superior** | El repositorio es privado y el gobierno Git de D2 exige *branch protection*, revisión por CODEOWNERS y *status checks* obligatorios. **En repositorios privados esas reglas requieren plan Team o Enterprise**: GitHub Free para organizaciones sólo protege ramas en repositorios públicos (verificado 2026-08-25 contra la documentación de GitHub) | `gh api orgs/<org> --jq .plan.name` |
| G6 | **2FA obligatoria en la Organización** | Exigida a todos los miembros. Es el control que hace no trivial el acceso de terceros al baseline | `gh api orgs/<org> --jq .two_factor_requirement_enabled` → `true` |
| G7 | **Dominio verificado** *(refuerzo, no bloqueante)* | Verificar el dominio DV en la Org acredita públicamente la titularidad y habilita restringir notificaciones al dominio | Requiere control DNS: depende de **A7**. Se cierra con A7, no antes |
| G8 | **Inventario limpio de cuentas personales** | Ningún repositorio, Project, secreto de Actions o paquete del proyecto en cuentas personales | `gh api users/<cuenta>/repos --jq '.[].name'` sin activos VT; declaración firmada si hubo alguno y se migró |

**Sobre G5 y el presupuesto.** Este es el punto que convierte A4 en un gasto y no en un trámite: el plan Team se factura por miembro y mes. Sin él, la regla de release «la suite cross-tenant en verde es condición de merge» no es exigible técnicamente — queda como acuerdo, y un acuerdo no es un control. La alternativa de abrir el repositorio al público para obtener protección gratuita **está descartada**: contradice el freeze y la confidencialidad de A8 (R5). Por tanto **A4 no cierra sin decisión de A10**.

---

## 3. Secuencia de ejecución

El orden importa: invertirlo obliga a rehacer o deja evidencia que no se puede reconstruir después.

1. **Constituir la Organization** desde una identidad DV, con nombre acordado (irreversible en la práctica: renombrar rompe URLs y remotos).
2. **Owners y facturación** — añadir el segundo *owner* DV (G3), fijar medio de pago y correo de facturación DV (G4), contratar plan Team (G5).
3. **Endurecer la Org** — 2FA obligatoria (G6); política de creación de repositorios restringida a *owners*; *base permissions* en `none` o `read`.
4. **Si la Org nació de una cuenta personal:** invitar al *owner* institucional, promoverlo, y **remover el personal** o dejar constancia fundada de por qué permanece. Anotarlo en §5.
5. **Crear el repositorio privado** `<org>/vinculaterritorio` y subir el esqueleto de `~/Desktop/vinculaterritorio-repo/` (cierra la parte pendiente de **D2**).
6. **Aplicar gobierno Git** — protección de `main`: PR obligatorio, revisión de CODEOWNERS, *status checks* estrictos, sin push directo. Sólo posible tras el paso 2 (G5).
7. **Completar §4 y §5 de este documento** con los valores reales.
8. **A4 → 🟢** y recién entonces cargar el backlog (**C6**).
9. **Altas de terceros: nunca antes de A8.** La secuencia §3 del documento A8 sitúa el alta en la Org como paso 5, posterior a la firma. A4 verde no autoriza invitar al freelancer; sólo habilita el lugar donde, una vez firmado, se le dará acceso.

---

## 3 bis. Runbook de ejecución — `dv-cl`

Reparto de trabajo: **el paso 1 es tuyo y no puede ser de otro modo.** GitHub.com **no expone endpoint REST para crear organizaciones** (verificado 2026-08-25: el `POST /admin/organizations` existe sólo en Enterprise Server, para administradores del servidor). La creación es exclusivamente web y ocurre dentro de tu sesión autenticada. Del paso 2 en adelante todo es automatizable.

### Paso 1 — Constituir la Organization *(manual, web)*

1. Iniciar sesión como **`vinculaterritorio`** y abrir `https://github.com/organizations/plan`.
2. **Nombre:** `dv-cl`.
3. **Correo de contacto: una dirección corporativa de Digital Ventures, no Gmail.** Es el dato que sostiene G2; si aquí va un correo personal, la Org nace bajo identidad personal y G-05 (traspaso) pasa a ser obligatorio.
4. Elegir **«A business or institution»**, no «My personal account»: determina a nombre de quién quedan plan y facturación.
5. **Plan:** puede empezar en Free. **D2 exige Team** por *branch protection* en repositorio privado; si A10 aún no aprueba el gasto, se crea en Free y se sube después — pero A4 no cierra hasta que el plan esté contratado (G5).
6. **No invitar a nadie.** El alta del freelancer va después de A8, nunca antes.

### Paso 2 — Endurecer la Org *(automatizable salvo el 2FA)*

```bash
gh api -X PATCH orgs/dv-cl \
  -f name="Digital Ventures" \
  -f billing_email="<correo-facturacion-dv>" \
  -f default_repository_permission=none \
  -F members_can_create_repositories=false \
  -F members_can_fork_private_repositories=false \
  -F web_commit_signoff_required=true
```

**El 2FA obligatorio (G6) no es escribible por API** — `two_factor_requirement_enabled` es de sólo lectura en `PATCH /orgs` (verificado contra la documentación el 2026-08-25). Se activa en *Settings → Authentication security → Require two-factor authentication*, y se verifica con `gh api orgs/dv-cl --jq .two_factor_requirement_enabled`.

### Paso 3 — Equipos que CODEOWNERS necesita

`CODEOWNERS` referencia siete equipos. **Un equipo inexistente hace que la regla se ignore en silencio**: el archivo parece gobernar y no gobierna.

```bash
for t in tech-lead security data qa iam ai devsecops; do
  gh api -X POST orgs/dv-cl/teams -f name="$t" -f privacy=closed >/dev/null && echo "creado @dv-cl/$t"
done
```

**Advertencia de secuencia con A9.** Cada equipo necesita al menos un miembro, y GitHub no permite aprobar tu propio PR. Mientras el Tech Lead humano no exista (**A9 🔴**) y haya una sola persona, exigir revisión de CODEOWNERS bloquea todo merge. Las salidas honestas son dos: dejar la protección activa sin marcar *«Do not allow bypassing»*, de modo que el *owner* pueda hacer merge dejando rastro en el audit log de cada excepción; o aceptar que no se mergea nada hasta que exista un segundo humano. Lo que no corresponde es desactivar la protección y anotar D2 como cumplido.

### Paso 4 — Repositorio y primer push

**Protocolo git: HTTPS** (decidido el 2026-08-25). El token de `gh` queda en el llavero de macOS y sirve tanto para `git push` como para los `gh api` de este runbook — una sola credencial, revocable de forma centralizada, que es lo que A8·R8 necesita al dar de baja a un tercero. El remoto debe ir en forma HTTPS: git usa el protocolo del remoto, no el configurado en `gh`.

```bash
gh repo create dv-cl/vinculaterritorio --private --description "VinculaTerritorio — plataforma de vinculación territorial"
cd ~/Desktop/vinculaterritorio-repo
git init -b main
git config user.email "<correo-dv>"   # que el primer commit no quede autorado con el Gmail personal
git add . && git commit -m "chore: estructura inicial, ADR y base de datos"
git remote add origin https://github.com/dv-cl/vinculaterritorio.git
git push -u origin main
```

### Paso 5 — Protección de `main` *(requiere plan Team)*

```bash
gh api -X PUT repos/dv-cl/vinculaterritorio/branches/main/protection \
  -F required_pull_request_reviews.require_code_owner_reviews=true \
  -F required_pull_request_reviews.required_approving_review_count=1 \
  -F required_status_checks.strict=true \
  -f 'required_status_checks.contexts[]=pull-request' \
  -F enforce_admins=false \
  -F restrictions=null
```

### Paso 6 — Backlog VS-01 *(cierra C6)*

```bash
python3 ~/Desktop/VinculaTerritorio/03_Ejecucion/D1_Backlog/D1_carga_github_issues.py --repo dv-cl/vinculaterritorio --dry-run
```

Revisar la salida en seco antes de la carga real de los 51 ítems.

### Paso 7 — Registrar la evidencia

Completar §4 y §5 de este documento con los valores reales y la salida fechada de los comandos de §6. Sólo entonces A4 pasa a 🟢.

---

## 4. Registro de la Organización (evidencia del gate)

**Organización constituida el 2026-08-25 13:53 UTC.** Valores leídos con sesión autenticada (`gh api orgs/dv-cl`) el 2026-08-25. G1 queda acreditada; el resto de las condiciones sigue abierto, y por eso **A4 permanece 🔴**.

| Campo | Valor verificado | Condición | Estado |
|---|---|---|---|
| Nombre (`login`) | `dv-cl` | G1 | 🟢 |
| URL | `https://github.com/dv-cl` | G1 | 🟢 |
| Fecha de creación | 2026-08-25 13:53 UTC | G1 | 🟢 |
| Cuenta creadora / único owner | `vinculaterritorio` (`type: User`) | G3 | 🔴 un solo owner |
| Correo de facturación | **`vinculaterritoriocl@gmail.com`** — dominio Gmail | G2, G4 | 🔴 |
| Nombre visible / descripción | `Digital Ventures` — **aplicado 2026-08-25** | G2 | 🟡 declarativo, no acreditativo |
| `billing_email` de la Org | sigue en dominio Gmail | G2 | 🔴 |
| Plan contratado | **`free`** | G5 | 🔴 sin *branch protection* en repo privado |
| 2FA obligatoria | **`false`** | G6 | 🔴 |
| *Base permissions* | `none` — **aplicado 2026-08-25** | G8 | 🟢 |
| Creación de repos por miembros | restringida a owners (`false`) — **aplicado 2026-08-25** | G8 | 🟢 |
| Fork de repos privados | deshabilitado (`false`) | G8 | 🟢 |
| Firma de commits web obligatoria | `true` — **aplicado 2026-08-25** | — | 🟢 |
| Dominio verificado | `is_verified: false` | G7 | 🔴 depende de A7 |
| Equipos para CODEOWNERS | **7 de 7 creados 2026-08-25**: `tech-lead`, `security`, `data`, `qa`, `iam`, `ai`, `devsecops` (privacidad `closed`) | D2 | 🟢 |
| Membresía de los equipos | 1 miembro cada uno: `vinculaterritorio`, añadido **automáticamente** por GitHub como *maintainer* al crearlos. **No es una designación** | A9 | 🔴 |
| Repositorio del proyecto | no creado | D2 | 🔴 |
| Protección de `main` | no aplicada | D2 | 🔴 |
| Activos en cuentas personales | ninguno: 0 repos en la Org y 0 en la cuenta | G8 | 🟢 |

**El hallazgo que decide A4 no es técnico: es de identidad.** La Org se constituyó a nombre de un correo `gmail.com`. G2 exige identidad institucional de Digital Ventures y G4 exige facturación de DV; con una dirección personal, ninguna de las dos se puede acreditar, por mucho que la Org exista y esté bien configurada. La condición A4 no dice «existe una Org»: dice que **DV la controla**, y hoy la controla una cuenta personal con correo personal.

**Esto encadena A4 con A7 de un modo que el checklist no anticipaba, y el 2026-08-25 el Sponsor confirmó que DV aún no tiene dominio.** Un correo corporativo `@<dominio-dv>` exige dominio y buzón, es decir A7. En consecuencia:

**A4 tiene hoy un techo de 🟡 — Org operativa, titularidad no acreditada — y no puede llegar a 🟢 antes que A7.** No hay atajo: cualquier otra dirección que se ponga en `billing_email` seguirá siendo un dominio de terceros.

**Lo que sí se preservó:** ningún activo del proyecto vive en cuenta personal. La Org está vacía y el esqueleto sigue siendo carpeta local. El orden correcto todavía es posible sin deshacer nada.

---

## 5. Registro de administradores y miembros

| # | Cuenta GitHub | Correo | Rol | Vínculo con DV | Alta | Baja |
|---|---|---|---|---|---|---|
| O-01 | `vinculaterritorio` | `vinculaterritoriocl@gmail.com` (facturación de la Org) | Owner | **no acreditado** — dominio personal | 2026-08-25 | — |
| O-02 | _(pendiente)_ | _(debe ser corporativo DV)_ | Owner | _(pendiente)_ | _(pendiente)_ | — |

**Nota sobre la membresía de los equipos.** Al crear un equipo por API, GitHub añade automáticamente como *maintainer* a la cuenta que ejecuta la llamada. Por eso los siete equipos figuran hoy con `vinculaterritorio` dentro: es un efecto del mecanismo, **no una designación de roles**. La consecuencia es que una sola cuenta personal aparece como Security, Data, QA, IAM, AI y DevSecOps a la vez.

Se dejan así, y no vacíos, porque un equipo sin miembros hace que GitHub **ignore en silencio** la línea de `CODEOWNERS` que lo nombra — el control aparenta existir y no existe. Entre un dueño provisional y ningún dueño, el provisional al menos es visible. **Corresponde al Sponsor confirmar o redistribuir esta membresía cuando A9 designe al Tech Lead humano**, y a cada tercero entrar sólo tras A8.

Un solo owner es punto único de falla (G3): baja, olvido de credenciales o pérdida del 2FA dejan huérfano el activo. Los terceros no se anotan aquí hasta tener fila completa en §4 del documento A8.

---

## 6. Verificación reproducible

Requiere GitHub CLI autenticado con una cuenta *owner*. **`gh` no está instalado en este equipo** (verificado 2026-08-25): `brew install gh && gh auth login`.

```bash
ORG=<org>
gh api orgs/$ORG --jq '{login, plan: .plan.name, two_factor_requirement_enabled, is_verified, default_repository_permission, members_can_create_repositories}'
gh api "orgs/$ORG/members?role=admin" --jq '.[].login'
gh api users/<cuenta-personal>/repos --jq '.[].full_name'
gh api repos/$ORG/vinculaterritorio/branches/main/protection --jq '{pr: .required_pull_request_reviews, codeowners: .required_pull_request_reviews.require_code_owner_reviews, checks: .required_status_checks}'
```

La salida de estos cuatro comandos, fechada, es la evidencia que respalda §4. `plan.name` y `two_factor_requirement_enabled` sólo son visibles para *owners*: que respondan ya acredita G3 en parte.

---

## 7. Qué desbloquea A4 y qué no

| Condición | Estado hoy | Efecto de A4 🟢 |
|---|---|---|
| **D2** Repositorio + gobierno Git | 🟡 escrito, sin repo | Se cierra en el mismo acto (pasos 5–6 de §3), si hay plan Team |
| **D3** Monorepo operativo | 🟡 falta `pnpm install` en repo real | Deja de estar bloqueado |
| **D5** CI/CD | 🟡 workflows escritos | PR checks ya ejecutables; el *deploy* a staging sigue bloqueado por **A5** (GCP) |
| **C6** Backlog en GitHub Projects | 🔴 bloqueado por A4 | Se ejecuta el script `D1_carga_github_issues.py` |
| **A8** Contratos de terceros | 🔴 | A4 es su paso 1; **no autoriza altas**, sólo las hace posibles tras la firma |
| **A5 / A6 / A7 / A9 / A10** | 🔴 | Sin cambio: son cuentas y decisiones independientes. A4 no acerca el Gate de Gobernanza a verde por sí solo — es 1 de 10 |

---

## 7 bis. Los dominios existen; la titularidad no

Verificado el 2026-08-25 contra el WHOIS de NIC Chile. **Rectifica lo registrado horas antes**, cuando el Sponsor indicó que no había dominio: hay dos, ambos creados el 2026-08-24.

| Dominio | Titular inscrito | `Registrant organisation` | NS delegados | Vence |
|---|---|---|---|---|
| `vinculaterritorio.cl` | Mikhail Jesua Salman Baddour — **persona natural** | **vacío** | **ninguno** | 2029-08-24 |
| `digitalventures.cl` | Mikhail Jesua Salman Baddour — **persona natural** | **vacío** | **ninguno** | 2029-08-24 |

**Tres correcciones a lo asentado antes.**

1. **A5 deja de ser imposible.** Existe dominio sobre el cual levantar Cloud Identity o Workspace, y con ello el *Organization resource* de GCP.
2. **Lo que falta no es hosting, es delegación DNS.** Ninguno de los dos dominios tiene servidores de nombres. A4, A5 y A6 no necesitan servidor web: necesitan poder publicar un registro **TXT** (verificación de propiedad) y registros **MX** (correo). Eso se resuelve delegando los NS desde el panel de NIC Chile a un proveedor de DNS, sin costo de hosting.
3. **A7 sigue 🔴, pero por otro motivo del que suponíamos.** No por ausencia de dominio, sino por titularidad: la condición exige «registro de dominio **a nombre de DV**», y ambos figuran a nombre de una persona natural, con el campo de organización vacío.

**El patrón conviene nombrarlo.** La Org de GitHub quedó con correo Gmail; los dos dominios, a nombre personal. Ninguno es un error grave por separado y los tres son baratos de corregir hoy — pero juntos son exactamente el riesgo RA-01 del Registro Día 0: activos críticos constituidos bajo una persona natural por la presión de avanzar. Cuesta una tarde ahora; después de que haya código, contratos firmados y un tercero trabajando, cuesta bastante más.

### Arquitectura de dominios recomendada

| Dominio | Rol | Qué cuelga de él |
|---|---|---|
| `digitalventures.cl` | **Identidad corporativa** | Cloud Identity/Workspace · *Organization resource* de GCP · `billing_email` de la Org de GitHub · cuentas owner · buzones del equipo |
| `vinculaterritorio.cl` | **Producto** | URLs de staging y producción · dominio personalizado de Auth0 |

La razón de no usar el dominio del producto para la identidad: **la Organization de GCP se asocia a exactamente un dominio y esa asociación no se cambia**. Montarla sobre `vinculaterritorio.cl` obliga a migrar proyectos entre organizaciones el día que DV tenga un segundo producto — y una empresa llamada Digital Ventures es razonable suponer que lo tendrá.

### Secuencia para destrabar A4, A5, A6 y A7

1. **Cambio de titular en NIC Chile a Digital Ventures (RUT)**, para ambos dominios. Requiere formulario de NIC Chile, copia del RUT del titular actual y del nuevo titular, y que el dominio no esté bloqueado. **Esto es lo que cierra A7**; los pasos 2 a 4 funcionan igual sin él, pero ninguno de los gates de gobernanza cierra mientras la titularidad sea personal.
2. **Delegar DNS** en ambos dominios. Habilita TXT y MX. Sin costo.
3. **Cloud Identity o Workspace sobre `digitalventures.cl`** — crea el *Organization resource* de GCP (**A5**) y, si es Workspace, los buzones corporativos.
4. **Volver a A4**: `billing_email` a una dirección `@digitalventures.cl` y alta del segundo owner institucional → cierra **G2**, **G3** y **G4**.

Los pasos 1 y 2 son independientes entre sí y pueden ir en paralelo. El 3 depende del 2; el 4 depende del 3.

---

## 8. Pendientes

| # | Pendiente | Owner | Bloquea |
|---|---|---|---|
| G-01 | ~~Confirmar qué existe~~ — **RESUELTO 2026-08-25: cuenta personal `mikhailjsb` (`type: User`), sin Organization.** Queda por descartar, con sesión autenticada, una Org de membresía privada (§1 bis) | Sponsor | Cerrado en lo esencial |
| G-06 | Decidir si la Org se crea desde una identidad institucional DV nueva (recomendado) o desde la cuenta personal con traspaso posterior (G-05) | Sponsor/Legal | Paso 1 de §3; determina si G-05 aplica |
| G-02 | ~~Nombre de la Organization~~ — **RESUELTO 2026-08-25: `dv-cl`** (§1 ter) | Sponsor | Cerrado |
| G-07 | **Verificado 2026-08-25: la Org se creó con `vinculaterritoriocl@gmail.com`. Existe `digitalventures.cl`, pero inscrito a nombre de persona natural y sin DNS delegado** (§7 bis). G2 y G4 se cierran con los pasos 2–4 de §7 bis; A7 exige además el cambio de titular | Sponsor/Legal | **A4 no pasa de 🟡 hasta tener correo `@digitalventures.cl`** |
| G-08 | Resolver el bloqueo de merge por CODEOWNERS con un solo humano (§3 bis, paso 3), o asumir el uso documentado de la excepción de *owner* | Tech Lead — vía **A9** | D2 operativo |
| G-03 | Aprobar el gasto del plan Team (G5). **Verificado: la Org está en plan `free`** | Sponsor — vía **A10** | G5, y con él D2 y la exigibilidad técnica de la regla de merge |
| G-04 | Designar el segundo *owner* DV (G3). **Verificado: hoy hay un solo owner** | Sponsor | G3 |
| G-05 | Si la Org nace de la cuenta personal `mikhailjsb`: ejecutar y documentar el traspaso del paso 4 de §3 — hoy es el escenario por defecto, dado que no consta identidad DV en GitHub | Sponsor/Legal | G2, G8 |
