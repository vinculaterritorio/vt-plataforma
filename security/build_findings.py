"""Genera SAST_FINDINGS.json. Existe para que el JSON sea DERIVADO y no escrito
a mano: un catalogo de hallazgos que se edita a mano se desincroniza del informe."""
import json
import datetime

BASELINE = {
    "repository": "F:/Code/VT",
    "remote": "https://github.com/vinculaterritorio/requerimientos.git",
    "visibility": "PRIVATE",
    "visibility_verified_with": "gh repo view vinculaterritorio/requerimientos --json visibility",
    "commit": "ad9390ae517d2bd2e25cb5fc968e2e77116334bf",
    "branch": "main",
    "commit_date": "2026-09-15T11:13:52-03:00",
    "commit_subject": "ci: retirar GitHub Actions y bajar la puerta a la maquina",
    "analysis_date": "2026-09-15T11:18:42-03:00",
    "tracked_files": 1121,
    "loc_ts_tsx_js_mjs": 110663,
    "working_tree": "limpio salvo security/ (entregables de esta evaluacion, no versionados)",
    "history_commits": 562,
}

TOOLS = [
    {"name": "semgrep", "version": "1.174.0", "invocation": "semgrep --metrics=off --sarif --config p/default --config p/owasp-top-ten --config p/secrets --config p/react --config p/sql-injection --config p/javascript --config p/typescript --config p/docker",
     "rules_loaded": 1146, "files_scanned": 972, "raw_results": 33, "exit_code": 0, "evidence": "SAST_EVIDENCE/semgrep.sarif.json"},
    {"name": "eslint + eslint-plugin-security", "version": "eslint 10.10.0 / eslint-plugin-security 4.0.1",
     "raw_results": 7, "errors": 0, "warnings": 7, "exit_code": 0,
     "evidence": "SAST_EVIDENCE/eslint-api.json, eslint-web.json, eslint-packages.json"},
    {"name": "pnpm audit", "version": "pnpm 9.12.0 (corepack, declarado en packageManager)",
     "raw_results": 12, "exit_code": 1, "evidence": "SAST_EVIDENCE/pnpm-audit.json"},
    {"name": "git grep / git log -S", "version": "git 2.55.0.windows.3", "evidence": "SAST_EVIDENCE/baseline-git.txt"},
    {"name": "revision manual dirigida por arquitectura (HITL)", "version": "n/a",
     "scope": "auth/OIDC/PKCE, RLS y aislamiento multi-tenant, PolicyGuard, proxy BFF, middleware, exportaciones, modulo IA, cabeceras, limites de peticion"},
    {"name": "CHSecurity framework/runner.py modulo 40_sast_analysis", "version": "repo F:/C4A/chsecurity",
     "invocation": "runner.py init/research/run vinculaterritorio 40_sast_analysis",
     "project": "F:/C4A/chsecurity/proyectos/certificaciones/vinculaterritorio",
     "result": "OK en la segunda ejecucion (7 hallazgos agregados por CWE). La primera devolvio un PASS falso — ver limitations[0] y limitations[1].",
     "evidence": "proyectos/certificaciones/vinculaterritorio/resultados.json"},
]

TOOLS_UNAVAILABLE = [
    {"name": "gitleaks", "reason": "no instalado"},
    {"name": "trufflehog", "reason": "no instalado"},
    {"name": "trivy", "reason": "no instalado"},
    {"name": "osv-scanner", "reason": "no instalado"},
    {"name": "CodeQL CLI", "reason": "no instalado — sin analisis de flujo interprocedural de CodeQL"},
    {"name": "snyk", "reason": "no instalado"},
    {"name": "bandit", "reason": "no aplica: el target no tiene codigo Python en produccion"},
]

F = []

F.append({
    "id": "VT-SAST-001",
    "title": "Secreto de firma JWT de Supabase y contrasena de base de datos en claro dentro de un archivo versionado",
    "severity": "HIGH",
    "confidence": "HIGH",
    "confidence_note": "ALTA sobre el hecho de la exposicion (verificado con git ls-files + git grep). MEDIA sobre la explotabilidad: depende de si el proyecto Supabase sigue existiendo, y comprobarlo exige tocarlo, que esta fuera de alcance.",
    "cwe": ["CWE-798: Use of Hard-coded Credentials", "CWE-540: Inclusion of Sensitive Information in Source Code"],
    "owasp": ["A07:2021 Identification and Authentication Failures", "A05:2021 Security Misconfiguration"],
    "file": "docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md",
    "lines": [30, 31],
    "component": "Documentacion de despliegue versionada",
    "description_technical": (
        "El archivo contiene dos credenciales con su valor completo: en la linea 30, "
        "SUPABASE_JWT_SECRET con 88 caracteres base64 (el secreto con que se FIRMAN los JWT "
        "del proyecto Supabase: quien lo tiene puede acunar un token valido para cualquier "
        "usuario y cualquier rol, incluido service_role); en la linea 31, DATABASE_URL con "
        "usuario, contrasena de 16 caracteres y host del pooler de Supabase en claro. "
        "El archivo esta versionado (git ls-files lo devuelve) y presente en el arbol de HEAD. "
        "En ESE MISMO archivo, AUTH0_CLIENT_SECRET y GEMINI_API_KEY si fueron sustituidos por "
        "marcadores de revocacion el 09-09-2026 y el 13-09-2026. La remediacion de aquel "
        "incidente fue PARCIAL: limpio las dos credenciales con prefijo reconocible y dejo "
        "intactas las dos que no lo tienen."
    ),
    "source": "No aplica (no es un flujo de datos: es divulgacion de credencial en reposo).",
    "sink": "Arbol de git del repositorio y su historial; replicado en origin/main y en toda copia clonada.",
    "flow": "commit fa4c161 (creacion del documento) -> 1af5c6c (archivado a docs/historico/) -> db94893 (reorganizacion) -> presente en HEAD ad9390ae -> empujado a origin/main.",
    "evidence": {
        "command": "git grep -nE '(SECRET|TOKEN|KEY|PASSWORD)\\s*[:=]\\s*\"?[A-Za-z0-9+/=_-]{32,}' -- ':!pnpm-lock.yaml'",
        "masked_output": [
            "docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:30:SUPABASE_JWT_SECRET=\"W0nV70c2uteY****REDACTED****pw==\"  (88 chars base64)",
            "docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md:31:DATABASE_URL=\"postgres://postgres.xqhynzwcbzbzjwbokkym:****REDACTED****@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true\""
        ],
        "tracked": "git ls-files docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md -> devuelve la ruta (esta versionado)",
        "note": "Los valores NO se reproducen completos en ningun entregable de esta evaluacion."
    },
    "preconditions": [
        "Acceso de lectura al repositorio. El repositorio es PRIVADO (verificado), asi que el conjunto expuesto son los colaboradores actuales e historicos y cualquiera que haya clonado.",
        "Para impacto real: que el proyecto Supabase xqhynzwcbzbzjwbokkym siga existiendo y aceptando conexiones."
    ],
    "impact": (
        "Si el proyecto Supabase sigue vivo: forja de JWT arbitrarios (suplantacion de cualquier "
        "usuario y del rol de servicio) y acceso directo a la base de datos con la contrasena del "
        "pooler. Perdida total de confidencialidad, integridad y disponibilidad de ESE proyecto. "
        "Si el proyecto fue eliminado, el impacto tecnico es nulo y queda solo la exposicion historica."
    ),
    "likelihood": "MEDIA. El repositorio es privado, lo que reduce mucho la superficie frente al escenario publico. Pero la credencial lleva meses en el historial y no se puede saber quien la copio.",
    "existing_controls": [
        "El repositorio es privado (verificado con gh, 2026-09-15).",
        "scripts/check-secretos.mjs esta cableado en la verificacion autoritativa — pero NO detecta estas dos formas (ver VT-SAST-002).",
        "docs/operaciones/SECRETO-FILTRADO.md documenta el incidente del 09-09 y su doctrina de rotacion. La doctrina es correcta; su aplicacion en este archivo quedo incompleta."
    ],
    "recommendation": [
        "1. PRIMERO rotar, y solo despues limpiar. Determinar si el proyecto Supabase xqhynzwcbzbzjwbokkym existe. Si existe: rotar el JWT secret y la contrasena de la base en el panel de Supabase, hoy. Si no se usa: eliminar el proyecto, que es la rotacion definitiva.",
        "2. Sustituir ambos valores en el archivo por marcadores, con la misma forma que ya se uso para AUTH0_CLIENT_SECRET y GEMINI_API_KEY, apuntando a docs/operaciones/SECRETO-FILTRADO.md.",
        "3. Actualizar SECRETO-FILTRADO.md: hoy afirma que se comprobo el resto del repositorio. Se comprobo con una puerta que no podia ver estas formas. Esa frase, tal como esta, es la razon por la que nadie volvio a mirar.",
        "4. NO reescribir el historial como reparacion. El propio documento del equipo ya lo dice y tiene razon: no alcanza a las copias distribuidas. Rotar es lo unico que repara.",
        "5. Corregir tambien la afirmacion de que el secreto 'sigue siendo publico': el repositorio es privado. Sobreestimar la exposicion desgasta la credibilidad del registro igual que subestimarla."
    ],
    "fix_example": "SUPABASE_JWT_SECRET=\"<ROTADO-2026-09-15 — el valor real estuvo aqui; ver docs/operaciones/SECRETO-FILTRADO.md>\"",
    "tool": ["semgrep: generic.secrets.security.detected-generic-secret", "git grep (manual)"],
    "validation_status": "CONFIRMADO (exposicion). REQUIERE VALIDACION (explotabilidad: estado del proyecto Supabase).",
    "cvss": {
        "version": "4.0",
        "vector": "CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N",
        "band": "HIGH",
        "score_note": "No se fija un numerico definitivo: el factor que decide el impacto —si el proyecto Supabase sigue vivo— no es verificable sin tocarlo, y eso esta fuera de alcance. Bajo el supuesto 'proyecto vivo' el vector cae en banda HIGH; bajo 'proyecto eliminado' el impacto tecnico es nulo y queda solo la exposicion historica."
    },
})

F.append({
    "id": "VT-SAST-002",
    "title": "La puerta de secretos solo reconoce credenciales con prefijo, y es ciega justo a las formas que sobrevivieron",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-693: Protection Mechanism Failure"],
    "owasp": ["A05:2021 Security Misconfiguration"],
    "file": "scripts/check-secretos.mjs",
    "lines": [43],
    "component": "Puerta de verificacion local (scripts/verificacion-autoritativa.sh)",
    "description_technical": (
        "La puerta detecta solo formas identificables por prefijo: GOCSPX-, AIza, sk-, ghp_, AKIA y "
        "cabeceras de clave privada. Es una decision consciente y esta argumentada en el propio archivo: "
        "'no intenta adivinar una contrasena' porque eso es indecidible y una puerta ruidosa se apaga. "
        "El argumento es correcto y la conclusion se queda corta: existen dos formas que NO son "
        "indecidibles y que hoy no se miran. Un secreto base64 de >=40 caracteres asignado a una "
        "variable cuyo nombre contiene SECRET, y una URL de conexion con contrasena embebida "
        "(esquema://usuario:contrasena@host), tienen forma reconocible sin ambiguedad. Son exactamente "
        "las dos de VT-SAST-001."
    ),
    "source": "No aplica.",
    "sink": "No aplica.",
    "flow": "Este hallazgo es la CAUSA ESTRUCTURAL de VT-SAST-001: explica por que la remediacion del 09-09-2026 dejo dos credenciales dentro del mismo archivo que limpio.",
    "evidence": {
        "command": "grep -nE 'patron' scripts/check-secretos.mjs",
        "output": "scripts/check-secretos.mjs:43:  { nombre: \"secreto de cliente de Google OAuth\", patron: /GOCSPX-[A-Za-z0-9_-]{20,}/g },",
        "corroboration": "El archivo docs/historico/2026-09/DEPLOYMENT_PROCEDURE.md pasa la puerta hoy, teniendo dentro dos credenciales reales."
    },
    "preconditions": ["Ninguna. Es un hueco permanente de cobertura."],
    "impact": "Una credencial sin prefijo puede entrar al repositorio y llegar a origin sin que nada avise, que es precisamente lo ocurrido.",
    "likelihood": "ALTA — ya ocurrio.",
    "existing_controls": ["La puerta existe, corre y funciona para las formas que si cubre. Tiene pruebas propias en scripts/pruebas/check-secretos.test.mjs."],
    "recommendation": [
        "Anadir dos patrones, no una lista de nombres: (a) /(SECRET|JWT_SECRET)\\s*[:=]\\s*\"?[A-Za-z0-9+/]{40,}={0,2}/ y (b) /(postgres|postgresql|mysql|mongodb|redis|amqp):\\/\\/[^:\\/@\\s]+:[^@\\s]{8,}@/ .",
        "Anadir a scripts/pruebas/check-secretos.test.mjs un caso por cada forma nueva, y un caso negativo con un marcador de documentacion (USER:PASSWORD@host) para que la puerta siga sin castigar a las guias.",
        "Los marcadores ya presentes en docs/ (USER:PASSWORD, vt_app:PASSWORD, neon_user:PASSWORD) deben seguir pasando: la prueba negativa es la que evita que el arreglo sea borrar documentacion."
    ],
    "fix_example": "{ nombre: \"URL de conexion con contrasena\", patron: /(postgres|postgresql|mysql|mongodb):\\/\\/[^:\\/@\\s]+:[^@\\s]{8,}@/g },",
    "tool": ["revision manual (HITL)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "no aplicable", "band": "MEDIUM",
             "score_note": "CVSS mide vulnerabilidades explotables, no huecos de cobertura de un control. Se clasifica MEDIUM por su efecto demostrado: es lo que permitio que VT-SAST-001 siguiera vivo seis dias despues de que se auditara ese mismo archivo."},
})

F.append({
    "id": "VT-SAST-003",
    "title": "Las imagenes de contenedor borran el lockfile e instalan dependencias sin fijar version",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-1357: Reliance on Insufficiently Trustworthy Component", "CWE-494: Download of Code Without Integrity Check"],
    "owasp": ["A08:2021 Software and Data Integrity Failures"],
    "file": "Dockerfile.api",
    "lines": [19],
    "also_in": ["Dockerfile.web:19"],
    "component": "Imagenes de desarrollo (docker-compose.yml las construye: servicios api y web)",
    "description_technical": (
        "'RUN rm -f pnpm-lock.yaml && pnpm install --no-optional'. El comentario que lo acompana "
        "—'regenerar en Alpine sin problemas'— describe un problema real de plataforma, pero la "
        "solucion elegida elimina el unico artefacto que garantiza que la imagen contenga las mismas "
        "dependencias que se auditaron. Cada build resuelve el rango semver contra el registry EN ESE "
        "MOMENTO: una version nueva y comprometida de cualquier dependencia transitiva entra sola. "
        "Es tambien lo que anula, dentro de la imagen, los cuatro overrides de seguridad de package.json "
        "(multer, glob, picomatch, tmp). Dockerfile (produccion/Railway) NO tiene este defecto: usa "
        "--frozen-lockfile, correctamente."
    ),
    "source": "Registry npm (no controlado por el proyecto).",
    "sink": "node_modules de la imagen -> codigo que se ejecuta en el contenedor.",
    "flow": "docker compose up --build -> Dockerfile.api:19 -> rm pnpm-lock.yaml -> pnpm install resuelve latest-en-rango -> dependencia arbitraria dentro de la imagen.",
    "evidence": {
        "command": "sed -n '19p' Dockerfile.api",
        "output": "RUN rm -f pnpm-lock.yaml && pnpm install --no-optional"
    },
    "preconditions": ["Construir la imagen (docker compose up --build, docker-setup.ps1/.sh).", "Que una dependencia transitiva publique una version maliciosa dentro del rango semver."],
    "impact": "Ejecucion de codigo de terceros no auditado dentro del contenedor de desarrollo, con acceso a la base local y a las variables de entorno del compose (incluido AUTH0_CLIENT_SECRET, que el compose pasa desde el entorno).",
    "likelihood": "BAJA-MEDIA. Requiere un ataque de cadena de suministro en ventana; el escenario ha dejado de ser teorico en el ecosistema npm.",
    "existing_controls": ["Dockerfile de produccion usa --frozen-lockfile.", "package.json declara overrides para cuatro paquetes con CVE conocido."],
    "recommendation": [
        "Copiar pnpm-lock.yaml a la imagen y usar 'pnpm install --frozen-lockfile'. Si el motivo original era una dependencia nativa que no compila en Alpine, resolverlo con 'pnpm install --frozen-lockfile --ignore-scripts' o fijando esa dependencia, no descartando el candado entero.",
        "Si de verdad hace falta una instalacion distinta en Alpine, dejarla escrita en el Dockerfile con su motivo medido, como ya se hace en el resto del repositorio."
    ],
    "fix_example": "COPY pnpm-lock.yaml ./\nRUN pnpm install --frozen-lockfile --no-optional",
    "tool": ["revision manual (HITL)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:L/AC:H/AT:P/PR:N/UI:P/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N", "band": "MEDIUM",
             "score_note": "AT:P y AC:H reflejan que exige una publicacion maliciosa en ventana. Afecta a imagenes de desarrollo, no a la de produccion."},
})

F.append({
    "id": "VT-SAST-004",
    "title": "Los cuatro contenedores corren como root: ninguna imagen declara USER",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-250: Execution with Unnecessary Privileges"],
    "owasp": ["A04:2021 Insecure Design", "A05:2021 Security Misconfiguration"],
    "file": "Dockerfile",
    "lines": [19],
    "also_in": ["Dockerfile.api", "Dockerfile.web", "Dockerfile.postgres"],
    "component": "Imagenes de contenedor (produccion Railway + desarrollo)",
    "description_technical": (
        "Ninguno de los cuatro Dockerfile contiene una directiva USER (verificado: grep -c '^USER' "
        "devuelve 0 en los cuatro). El proceso queda como uid 0 dentro del contenedor. Sobre la imagen "
        "de PRODUCCION esto importa mas: cualquier ejecucion de codigo que se consiga en el proceso "
        "Node arranca ya con privilegios maximos dentro del contenedor, y se elimina la barrera que "
        "separa 'comprometer la aplicacion' de 'comprometer el contenedor'."
    ),
    "source": "No aplica (endurecimiento).",
    "sink": "Proceso Node ejecutando como uid 0.",
    "flow": "Es un multiplicador de impacto, no una via de entrada: convierte cualquier RCE futura en una con privilegios de root en el contenedor.",
    "evidence": {
        "command": "for f in Dockerfile Dockerfile.api Dockerfile.web Dockerfile.postgres; do echo \"$f: $(grep -c '^USER' $f)\"; done",
        "output": "Dockerfile: 0\nDockerfile.api: 0\nDockerfile.web: 0\nDockerfile.postgres: 0"
    },
    "preconditions": ["Requiere otra vulnerabilidad que permita ejecutar codigo. Por si solo no es explotable."],
    "impact": "Escalada dentro del contenedor; superficie mayor para escapar del contenedor si coincide con un fallo del runtime.",
    "likelihood": "BAJA como via inicial; ALTA como agravante si aparece cualquier RCE.",
    "existing_controls": ["La imagen base node:22-alpine trae un usuario 'node' sin privilegios, ya creado: activarlo es una linea."],
    "recommendation": [
        "Anadir 'USER node' antes del CMD en las cuatro imagenes, ajustando la propiedad de /app con --chown en los COPY.",
        "Dockerfile.postgres: usar el usuario postgres de la imagen oficial en lugar de root."
    ],
    "fix_example": "COPY --chown=node:node apps/api ./apps/api\nUSER node\nCMD [\"pnpm\", \"exec\", \"tsx\", \"src/main.ts\"]",
    "tool": ["semgrep: dockerfile.security.missing-user.missing-user", "revision manual (HITL)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:L/AC:L/AT:N/PR:H/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N", "band": "MEDIUM",
             "score_note": "PR:H porque exige comprometer antes el proceso. La severidad es de agravante, no de vector de entrada."},
})

F.append({
    "id": "VT-SAST-005",
    "title": "El origen web —el que pinta HTML y guarda la cookie de sesion— se sirve sin ninguna cabecera de seguridad",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-1021: Improper Restriction of Rendered UI Layers", "CWE-693: Protection Mechanism Failure"],
    "owasp": ["A05:2021 Security Misconfiguration"],
    "file": "apps/web/next.config.js",
    "lines": [1],
    "also_in": ["apps/web/vercel.json", "apps/web/src/middleware.ts"],
    "component": "Frontend Next.js (Vercel)",
    "description_technical": (
        "helmet esta bien configurado en apps/api/src/main.ts:113 —CSP, HSTS con preload, frameguard "
        "deny, noSniff, referrerPolicy— pero se aplica a la API NestJS, que responde JSON. El origen "
        "que sirve HTML, ejecuta JavaScript y sobre el que vive la cookie vt_sid es apps/web, y ahi no "
        "hay ninguna cabecera: next.config.js no define headers(), vercel.json no define headers, y "
        "middleware.ts solo redirige. Verificado: grep de headers()/Content-Security-Policy/"
        "X-Frame-Options/Strict-Transport en los tres archivos no devuelve nada. Resultado practico: "
        "la aplicacion se puede embeber en un iframe de cualquier origen (clickjacking sobre acciones "
        "de sesion), no hay CSP que limite el dano de un XSS futuro, y no hay HSTS emitida por la "
        "aplicacion."
    ),
    "source": "Navegador de la persona autenticada.",
    "sink": "Documento HTML servido sin politica.",
    "flow": "Peticion del navegador a apps/web -> Next.js responde el documento -> ninguna cabecera de seguridad en la respuesta -> el navegador aplica sus valores por defecto, que son permisivos.",
    "evidence": {
        "command": "grep -rn 'headers()|X-Frame-Options|Content-Security-Policy|Strict-Transport' apps/web/next.config.js apps/web/vercel.json apps/web/src/middleware.ts",
        "output": "(sin coincidencias)",
        "contrast": "apps/api/src/main.ts:113-127 si define helmet con CSP, HSTS, frameguard y referrerPolicy — sobre la API, no sobre el front."
    },
    "preconditions": ["Para clickjacking: que la persona con sesion activa visite una pagina del atacante.", "Para el resto: que exista ademas un XSS."],
    "impact": "Clickjacking sobre acciones autenticadas; ausencia de contencion si aparece un XSS; degradacion a HTTP en el primer contacto sin HSTS.",
    "likelihood": "MEDIA para clickjacking (no exige otra vulnerabilidad). BAJA para lo demas.",
    "existing_controls": [
        "Cookie de sesion HttpOnly + SameSite=Lax + Secure en produccion (apps/api/src/auth/cookies.ts) — mitiga CSRF y robo por script, no clickjacking.",
        "React escapa por defecto y el unico dangerouslySetInnerHTML (apps/web/src/app/layout.tsx:101) recibe una constante estatica de @vt/ui, no datos de usuario."
    ],
    "recommendation": [
        "Definir headers() en apps/web/next.config.js para todas las rutas: Content-Security-Policy, X-Frame-Options: DENY (o frame-ancestors 'none'), Strict-Transport-Security, X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin.",
        "El script de arranque de apariencia (layout.tsx:101) obliga a 'unsafe-inline' o a un nonce. Preferir nonce por peticion antes que abrir script-src.",
        "Empezar con Content-Security-Policy-Report-Only para medir que rompe antes de imponerla, en lugar de adivinar."
    ],
    "fix_example": "async headers() {\n  return [{ source: '/:path*', headers: [\n    { key: 'X-Frame-Options', value: 'DENY' },\n    { key: 'X-Content-Type-Options', value: 'nosniff' },\n    { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },\n  ]}];\n}",
    "tool": ["revision manual (HITL)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:A/VC:N/VI:L/VA:N/SC:N/SI:N/SA:N", "band": "MEDIUM",
             "score_note": "Vector calculado para el escenario clickjacking, que es el unico que no depende de otra vulnerabilidad. El valor defensivo de la CSP no se captura en CVSS."},
})

F.append({
    "id": "VT-SAST-006",
    "title": "La capacidad de administrador de plataforma se toma por orden de llegada, desde un endpoint sin politica declarada",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-1188: Initialization of a Resource with an Insecure Default", "CWE-284: Improper Access Control"],
    "owasp": ["A01:2021 Broken Access Control", "A04:2021 Insecure Design"],
    "file": "apps/api/src/controllers/platform-admin.controller.ts",
    "lines": [154, 167, 169],
    "component": "PlatformAdminController — capacidad cross-tenant",
    "description_technical": (
        "PolicyGuard esta registrado como APP_GUARD global, y la cobertura medida es casi perfecta: de "
        "28 controladores, todos declaran @RequirePolicy en cada handler salvo cuatro casos deliberados "
        "(context, health, session, test-session). El unico hueco en un controlador PRIVILEGIADO esta "
        "aqui: de 13 handlers, 11 llevan @RequirePolicy('platform.admin') y dos no. Uno es GET "
        "/admin/platform (informativo). El otro es POST /admin/platform/actions/claim, que CONCEDE la "
        "capacidad de administrador de plataforma. Lo unico que exige es requireCtx(req) —una sesion "
        "valida— y que la tabla platform_admin este vacia. No exige membresia en ninguna organizacion, "
        "no exige rol, no exige invitacion. El primero que llegue con una sesion se queda con el control "
        "cross-tenant de la plataforma. Ademas, GET /admin/platform devuelve {claimed: false} a "
        "cualquiera con sesion, es decir, anuncia que la ventana esta abierta."
    ),
    "source": "POST /api/v1/admin/platform/actions/claim con cookie vt_sid valida.",
    "sink": "INSERT INTO platform_admin (apps/api/src/db/platform-admin.repository.ts:39-45).",
    "flow": "Autenticacion OIDC -> sesion vt_sid -> GET /admin/platform revela claimed=false -> POST /admin/platform/actions/claim -> claimPlatformAdmin() inserta si la tabla esta vacia -> la identidad obtiene lectura de todas las organizaciones, el directorio completo de personas y act-as sobre cualquier organizacion.",
    "evidence": {
        "command": "grep -nE '@(Get|Post|Patch)\\(|@RequirePolicy\\(' apps/api/src/controllers/platform-admin.controller.ts",
        "output": "154:  @Get(\"platform\")           <- sin @RequirePolicy\n167:  @Post(\"platform/actions/claim\")  <- sin @RequirePolicy\n169:  async claim(@Req() req: Request) {\n206:  @Get(\"organizations\")\n207:  @RequirePolicy(\"platform.admin\")   <- el resto si lo lleva",
        "coverage_measurement": "13 handlers HTTP / 11 @RequirePolicy en este controlador. En los otros 27 controladores la relacion es 1:1 salvo context, health, session y test-session."
    },
    "preconditions": [
        "Una sesion valida (es decir, haber pasado el login OIDC).",
        "Que la tabla platform_admin este vacia. En una instancia ya reclamada la respuesta es 409 y no hay nada que explotar.",
        "Encadenado con VT-SAST-007: si el alta automatica (JIT) esta activa, 'una sesion valida' equivale a 'cualquier cuenta de Google'."
    ],
    "impact": "Control administrativo cross-tenant: lectura de todas las organizaciones, directorio completo de personas, act-as sobre cualquier organizacion, desactivacion de personas.",
    "likelihood": "BAJA en una instancia productiva ya reclamada. ALTA en el arranque de una instancia nueva, y en cualquier entorno recreado desde cero (staging, demo, restauracion).",
    "existing_controls": [
        "Exige sesion autenticada: requireCtx lanza 401 sin identidad.",
        "claimPlatformAdmin es ATOMICO: pg_advisory_lock + INSERT ... WHERE NOT EXISTS. Se intento refutar una condicion de carrera y no existe.",
        "Segundo reclamo -> 409. Probado en apps/api/src/platform-admin.test.ts:232.",
        "Una persona desactivada pierde la capacidad y la sesion (probado en platform-admin-wiring.test.ts)."
    ],
    "recommendation": [
        "Sacar el arranque del plano HTTP: sembrar el primer administrador con el CLI de migracion o con el mecanismo de platform_admin_pendiente, que ya existe en el repositorio (0052) y exige correo VERIFICADO por el proveedor. Ese mecanismo ya resuelve bien el problema; el endpoint claim es un camino paralelo mas debil hacia el mismo sitio.",
        "Mientras el endpoint exista: declarar @RequirePolicy explicita —aunque sea una politica 'platform.claim' que solo exija sesion— para que el hueco sea una decision escrita y no una omision, y para que la cobertura vuelva a ser 1:1 y medible.",
        "Cerrar la ventana por tiempo o por variable de entorno: que claim solo funcione dentro de los primeros N minutos del arranque, o solo con VT_PLATFORM_CLAIM_ENABLED=true.",
        "Que GET /admin/platform no revele 'claimed' a quien no es administrador: hoy le dice a cualquiera con sesion si la ventana esta abierta."
    ],
    "fix_example": "@Post(\"platform/actions/claim\")\n@RequirePolicy(\"platform.claim\")   // declarada, no omitida\n@HttpCode(200)\nasync claim(@Req() req: Request) { ... }",
    "tool": ["revision manual (HITL) — medicion de cobertura de @RequirePolicy por controlador"],
    "validation_status": "CONFIRMADO (el hueco de control). PROBABLE (explotabilidad: depende de que la instancia no este reclamada).",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:N/AC:L/AT:P/PR:L/UI:N/VC:H/VI:H/VA:L/SC:H/SI:H/SA:N", "band": "MEDIUM",
             "score_note": "AT:P recoge la condicion que no controla el atacante: que la instancia siga sin reclamar. SC:H/SI:H porque el alcance es cross-tenant: afecta a organizaciones distintas de la del atacante."},
})

F.append({
    "id": "VT-SAST-007",
    "title": "El alta automatica de identidades (JIT) esta implementada dos veces, con valores por defecto opuestos",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-1188: Initialization of a Resource with an Insecure Default", "CWE-710: Improper Adherence to Coding Standards"],
    "owasp": ["A05:2021 Security Misconfiguration"],
    "file": "apps/api/src/db/identity.repository.ts",
    "lines": [42, 43, 44, 45, 46, 47],
    "also_in": ["apps/api/src/auth/oidc.config.ts:78"],
    "component": "Resolucion de identidad OIDC",
    "description_technical": (
        "La misma decision de seguridad —si un login correcto crea una identidad nueva— se resuelve en "
        "dos sitios con criterios distintos. En oidc.config.ts:78: "
        "'allowJitProvisioning: env.AUTH_ALLOW_JIT_PROVISIONING === \"true\"', que sin variable es false. "
        "En identity.repository.ts:42-47: si la variable no esta puesta, devuelve "
        "'process.env.NODE_ENV !== \"production\"', es decir TRUE en cualquier entorno que no se declare "
        "produccion. Un despliegue sin NODE_ENV, o con NODE_ENV=development —que es exactamente lo que "
        "pone docker-compose.yml:53 para el servicio api— activa el alta automatica por omision. El "
        "propio docker-compose.yml lleva un comentario que identifica la consecuencia: 'con esa variable "
        "cualquiera entra sin credencial'. La observacion del equipo es correcta; lo que queda es que el "
        "arreglo se aplico al compose y no al valor por defecto del codigo."
    ),
    "source": "process.env.AUTH_ALLOW_JIT_PROVISIONING ausente + NODE_ENV distinto de 'production'.",
    "sink": "provisionIdentity() — creacion de una identidad canonica (identity.repository.ts:97-101).",
    "flow": "Login OIDC correcto -> resolveOrProvisionIdentity -> isJitProvisioningEnabled() sin variable -> NODE_ENV!=='production' -> true -> se crea identidad para cualquier cuenta que el proveedor autentique. Encadena con VT-SAST-006: esa identidad puede reclamar la plataforma si nadie lo hizo.",
    "evidence": {
        "command": "sed -n '42,47p' apps/api/src/db/identity.repository.ts",
        "output": "export function isJitProvisioningEnabled(): boolean {\n  const raw = process.env.AUTH_ALLOW_JIT_PROVISIONING;\n  if (raw === \"false\" || raw === \"0\") return false;\n  if (raw === \"true\" || raw === \"1\") return true;\n  return process.env.NODE_ENV !== \"production\";\n}",
        "divergence": "apps/api/src/auth/oidc.config.ts:78:    allowJitProvisioning: env.AUTH_ALLOW_JIT_PROVISIONING === \"true\",",
        "corroboration": "docker-compose.yml:53 fija NODE_ENV: development y su propio comentario advierte del efecto."
    },
    "preconditions": ["Despliegue sin AUTH_ALLOW_JIT_PROVISIONING explicita y sin NODE_ENV=production.", "Que el proveedor OIDC acepte cuentas fuera del tenant (Google como conexion social)."],
    "impact": "Cualquier cuenta que el proveedor autentique obtiene identidad en la plataforma. Sin membresia no accede a datos de organizacion (lo impide RLS), pero si alcanza el endpoint claim de VT-SAST-006.",
    "likelihood": "MEDIA. Produccion en Vercel/Railway suele fijar NODE_ENV=production; staging, demos y entornos levantados con el compose no.",
    "existing_controls": [
        "RLS impide ver datos de cualquier organizacion sin membresia: una identidad sin membresia no ve nada.",
        "El panel de administracion muestra el estado del alta automatica (platform-admin.controller.ts:280), asi que es auditable.",
        "En produccion declarada, el valor por defecto es el seguro."
    ],
    "recommendation": [
        "Unificar: que exista UNA funcion que decida esto y que las dos rutas la llamen. Dos implementaciones de la misma regla es una que un dia deja de estar de acuerdo con la otra, y aqui ya no lo estan.",
        "Que el valor por defecto sea el seguro en todos los entornos: false salvo declaracion explicita. Deducir el valor de NODE_ENV convierte una variable de empaquetado en una decision de seguridad.",
        "Si un entorno de desarrollo necesita alta automatica, que la declare: AUTH_ALLOW_JIT_PROVISIONING=true escrita a la vista."
    ],
    "fix_example": "// identity.repository.ts — una sola fuente, valor por defecto seguro\nexport function isJitProvisioningEnabled(): boolean {\n  return process.env.AUTH_ALLOW_JIT_PROVISIONING === \"true\";\n}",
    "tool": ["revision manual (HITL)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:N/VC:L/VI:L/VA:N/SC:L/SI:L/SA:N", "band": "MEDIUM",
             "score_note": "Por si solo el impacto es bajo: RLS contiene a una identidad sin membresia. La severidad MEDIUM viene del encadenamiento con VT-SAST-006."},
})

F.append({
    "id": "VT-SAST-008",
    "title": "14 vulnerabilidades conocidas en dependencias: 11 moderate, 3 low",
    "severity": "MEDIUM",
    "confidence": "HIGH",
    "cwe": ["CWE-1395: Dependency on Vulnerable Third-Party Component"],
    "owasp": ["A06:2021 Vulnerable and Outdated Components"],
    "file": "pnpm-lock.yaml",
    "lines": [1],
    "component": "Dependencias (SCA, no SAST)",
    "description_technical": (
        "pnpm audit sobre 924 dependencias devuelve 12 advisories, 0 critical y 0 high. Las que importan "
        "en produccion: @nestjs/core <=11.1.17 (CVE-2026-35515, neutralizacion indebida de elementos "
        "especiales en la salida); qs 6.14.2 con tres advisories (CVE-2026-8723 DoS, CVE-2026-82562 "
        "bypass del limite de array, CVE-2026-82417 DoS), que llega por body-parser dentro de "
        "@nestjs/platform-express; file-type 20.4.1 con dos (bucle infinito en parser ASF y bomba de "
        "descompresion ZIP), que llega por @nestjs/common; body-parser <1.20.6 (CVE-2026-12590). "
        "El resto —ajv, webpack, vitest/@vitest/mocker— entra solo por herramientas de build y prueba. "
        "El gate CI retirado usaba --audit-level=high, asi que estos 14 pasaban en verde: no es que "
        "hayan aparecido hoy, es que el umbral no los miraba."
    ),
    "source": "Registry npm.",
    "sink": "Ejecucion del servidor NestJS.",
    "flow": "Cadena transitiva: apps/api -> @nestjs/platform-express -> body-parser -> qs; apps/api -> @nestjs/common -> file-type.",
    "evidence": {
        "command": "pnpm audit --json",
        "output": "metadata.vulnerabilities = {info:0, low:3, moderate:11, high:0, critical:0}; totalDependencies=924",
        "file": "SAST_EVIDENCE/pnpm-audit.json"
    },
    "preconditions": ["Para los DoS de qs/body-parser: alcanzar un endpoint que parsee cuerpo o querystring. Mitigado parcialmente por el limitador de peticiones."],
    "impact": "Denegacion de servicio contra la API; el resto son de superficie de build.",
    "likelihood": "MEDIA para los DoS de qs (la API es publica); BAJA para los de herramientas.",
    "existing_controls": [
        "Limitador de peticiones por identidad y por IP (apps/api/src/guards/limite-de-peticiones.middleware.ts).",
        "package.json ya declara overrides para multer, glob, picomatch y tmp: el equipo mantiene esta higiene."
    ],
    "recommendation": [
        "Subir @nestjs/core, @nestjs/common y @nestjs/platform-express a 11.1.18 o superior. Es un salto de major (10 -> 11) y merece su propia rama y verificacion; no entra en el mismo cambio que lo demas.",
        "Mientras tanto, anadir overrides para qs (>=6.16.0), body-parser (>=1.20.6) y file-type (>=21.3.2), que es el mecanismo que este repositorio ya usa para exactamente esto.",
        "Bajar el umbral de la puerta local a --audit-level=moderate. El umbral 'high' es el motivo por el que estos 14 llevan tiempo pasando en verde."
    ],
    "fix_example": "\"pnpm\": { \"overrides\": { \"qs@<6.16.0\": \">=6.16.0\", \"body-parser@<1.20.6\": \">=1.20.6\", \"file-type@<21.3.2\": \">=21.3.2\" } }",
    "tool": ["pnpm audit 9.12.0"],
    "validation_status": "CONFIRMADO (existencia). REQUIERE VALIDACION (alcanzabilidad real de cada CVE desde un endpoint expuesto).",
    "cvss": {"version": "4.0", "vector": "heredado de cada CVE — no se recalcula", "band": "MEDIUM",
             "score_note": "No se reasigna CVSS a vulnerabilidades de terceros: se cita el del advisory. La banda MEDIUM es el agregado de 11 moderate."},
})

F.append({
    "id": "VT-SAST-009",
    "title": "La instancia Cloud SQL de staging no exige SSL en las conexiones entrantes",
    "severity": "LOW",
    "confidence": "HIGH",
    "cwe": ["CWE-319: Cleartext Transmission of Sensitive Information", "CWE-326: Inadequate Encryption Strength"],
    "owasp": ["A02:2021 Cryptographic Failures"],
    "file": "infra/envs/staging/main.tf",
    "lines": [21],
    "component": "IaC OpenTofu — GCP staging",
    "description_technical": (
        "google_sql_database_instance.main define ip_configuration sin require_ssl = true. El bloque si "
        "hace lo importante —ipv4_enabled = false y private_network, es decir sin IP publica, solo acceso "
        "privado por VPC (ADR-043)—, y eso reduce mucho el riesgo. Queda la defensa en profundidad: "
        "dentro de la VPC el trafico a la base puede ir sin TLS, y quien alcance esa red lo ve."
    ),
    "source": "Cualquier cliente dentro de la VPC.",
    "sink": "Conexion PostgreSQL sin TLS obligatorio.",
    "flow": "Cliente en la VPC -> Cloud SQL sin exigencia de SSL -> credenciales y datos en claro dentro de la red privada.",
    "evidence": {
        "command": "semgrep --config p/default infra/",
        "output": "infra/envs/staging/main.tf:21 terraform.gcp.security.gcp-sql-database-require-ssl — Ensure all Cloud SQL database instance requires all incoming connections to use SSL",
        "context": "El mismo bloque declara ipv4_enabled = false y private_network = var.vpc_id."
    },
    "preconditions": ["Acceso a la VPC. Sin IP publica, no es alcanzable desde internet."],
    "impact": "Exposicion de credenciales y datos a quien ya este dentro de la red privada.",
    "likelihood": "BAJA.",
    "existing_controls": ["Sin IP publica (ipv4_enabled = false).", "Solo red privada (private_network).", "La cadena de conexion de la app ya usa sslmode=require en los documentos de despliegue."],
    "recommendation": ["Anadir 'require_ssl = true' (o ssl_mode = \"ENCRYPTED_ONLY\" en el provider google 6.x) dentro de ip_configuration, en staging y en el equivalente de produccion cuando se declare."],
    "fix_example": "ip_configuration {\n  ipv4_enabled    = false\n  private_network = var.vpc_id\n  ssl_mode        = \"ENCRYPTED_ONLY\"\n}",
    "tool": ["semgrep: terraform.gcp.security.gcp-sql-database-require-ssl"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:A/AC:H/AT:P/PR:N/UI:N/VC:H/VI:N/VA:N/SC:N/SI:N/SA:N", "band": "LOW",
             "score_note": "AV:A porque exige estar en la red privada."},
})

F.append({
    "id": "VT-SAST-010",
    "title": "El workspace pnpm no activa ninguna de sus defensas de cadena de suministro",
    "severity": "LOW",
    "confidence": "HIGH",
    "cwe": ["CWE-829: Inclusion of Functionality from Untrusted Control Sphere"],
    "owasp": ["A08:2021 Software and Data Integrity Failures"],
    "file": "pnpm-workspace.yaml",
    "lines": [1],
    "component": "Configuracion del gestor de paquetes",
    "description_technical": (
        "pnpm-workspace.yaml declara solo 'packages:'. Faltan las tres defensas que pnpm ofrece y que "
        "semgrep marca con confianza alta: minimumReleaseAge (espera antes de instalar una version "
        "recien publicada, que es la ventana en la que viven los ataques de cadena de suministro), "
        "trustPolicy: no-downgrade (impide que una actualizacion rebaje ajustes de seguridad) y "
        "blockExoticSubdeps: true (impide dependencias transitivas desde fuentes no confiables: git, "
        "URLs, tarballs). Exigen pnpm >= 10.21/10.26; el repositorio declara packageManager pnpm@9.12.0, "
        "asi que esto va unido a subir de version."
    ),
    "source": "Registry npm y fuentes exoticas.",
    "sink": "node_modules.",
    "flow": "pnpm install -> resolucion sin ninguna de las tres restricciones -> una version maliciosa recien publicada entra sin espera.",
    "evidence": {
        "command": "semgrep --config p/default pnpm-workspace.yaml",
        "output": "3 hallazgos con HIGH CONFIDENCE: pnpm-block-exotic-sub-dependencies, pnpm-minimum-release-age, pnpm-trust-policy (todos en pnpm-workspace.yaml:1)",
        "current_content": "packages:\n  - \"apps/*\"\n  - \"packages/*\""
    },
    "preconditions": ["Un ataque de cadena de suministro publicado en el registry."],
    "impact": "Ejecucion de codigo arbitrario en la maquina de quien instala y en las imagenes que se construyan.",
    "likelihood": "BAJA-MEDIA.",
    "existing_controls": ["pnpm-lock.yaml versionado y --frozen-lockfile en el Dockerfile de produccion.", "overrides declarados para cuatro paquetes con CVE."],
    "recommendation": [
        "Subir pnpm a >= 10.26 (actualizando packageManager) y anadir las tres claves a pnpm-workspace.yaml.",
        "minimumReleaseAge: 10080 (siete dias) es el valor que sugiere la regla; es una decision de compromiso entre frescura y ventana de ataque, y conviene escribirla con su motivo."
    ],
    "fix_example": "packages:\n  - \"apps/*\"\n  - \"packages/*\"\nminimumReleaseAge: 10080\ntrustPolicy: no-downgrade\nblockExoticSubdeps: true",
    "tool": ["semgrep: package_managers.pnpm.* (3 reglas)"],
    "validation_status": "CONFIRMADO",
    "cvss": {"version": "4.0", "vector": "no aplicable", "band": "LOW",
             "score_note": "Es ausencia de endurecimiento preventivo, no una vulnerabilidad con vector propio."},
})

F.append({
    "id": "VT-SAST-011",
    "title": "Contrasena de desarrollo fija y versionada para los roles de PostgreSQL",
    "severity": "LOW",
    "confidence": "HIGH",
    "cwe": ["CWE-798: Use of Hard-coded Credentials", "CWE-1393: Use of Default Password"],
    "owasp": ["A07:2021 Identification and Authentication Failures"],
    "file": "postgres-init/00-vt-roles.sql",
    "lines": [41],
    "also_in": ["postgres-init/20-local-roles.sql:34", "docker-compose.yml:55", "docker-compose.yml:56"],
    "component": "Inicializacion de base de datos local",
    "description_technical": (
        "Los roles vt_migrator y vt_app se crean con la contrasena literal 'vt_password_dev', presente en "
        "el repositorio y en la cadena de conexion de docker-compose.yml. Es coherente con un entorno "
        "local y el nombre lo declara. El riesgo no es el entorno local: es que estos scripts de "
        "inicializacion se ejecuten sobre una instancia alcanzable —una demo, un staging levantado con el "
        "mismo compose— y queden dos roles con una contrasena que esta escrita en el repositorio, uno de "
        "ellos con CREATEROLE."
    ),
    "source": "Repositorio.",
    "sink": "CREATE ROLE ... PASSWORD en la base.",
    "flow": "docker compose up -> postgres-init/*.sql -> roles con contrasena conocida. Si esa instancia es alcanzable, la credencial ya es publica dentro del circulo del repositorio.",
    "evidence": {
        "command": "grep -rnE 'PASSWORD' postgres-init/",
        "output": "postgres-init/00-vt-roles.sql:41:CREATE ROLE vt_migrator LOGIN CREATEROLE PASSWORD 'vt_password_dev';\npostgres-init/20-local-roles.sql:34:ALTER ROLE vt_app WITH PASSWORD 'vt_password_dev';"
    },
    "preconditions": ["Que estos scripts corran sobre una instancia alcanzable fuera de la maquina local."],
    "impact": "Acceso a la base con vt_app; con vt_migrator, ademas CREATEROLE, lo que permite escalar dentro de la base.",
    "likelihood": "BAJA — el uso previsto es estrictamente local.",
    "existing_controls": ["El nombre 'vt_password_dev' declara su alcance.", "docker-compose expone postgres en el puerto local.", "La instancia productiva no se aprovisiona con estos scripts."],
    "recommendation": [
        "Leer la contrasena de una variable de entorno con valor por defecto solo para local, en vez de literalizarla en el SQL.",
        "Anadir al arranque una comprobacion que rechace ejecutar postgres-init/ si NODE_ENV=production o si el host no es local: hoy nada impide que corran donde no deben."
    ],
    "fix_example": "CREATE ROLE vt_migrator LOGIN CREATEROLE PASSWORD :'vt_migrator_password';  -- psql -v desde el entorno",
    "tool": ["git grep (manual)"],
    "validation_status": "CONFIRMADO (existencia). FALSO POSITIVO como 'credencial filtrada': es una credencial de desarrollo declarada, no un secreto de produccion.",
    "cvss": {"version": "4.0", "vector": "CVSS:4.0/AV:A/AC:L/AT:P/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N", "band": "LOW",
             "score_note": "AT:P: exige que la instancia de desarrollo sea alcanzable, que no es el uso previsto."},
})

F.append({
    "id": "VT-SAST-012",
    "title": "Los cuatro overrides de seguridad dejan de aplicarse si alguien instala con pnpm 10 o superior",
    "severity": "LOW",
    "confidence": "HIGH",
    "cwe": ["CWE-1104: Use of Unmaintained Third Party Components"],
    "owasp": ["A06:2021 Vulnerable and Outdated Components"],
    "file": "package.json",
    "lines": [34],
    "component": "Configuracion de dependencias",
    "description_technical": (
        "package.json declara pnpm.overrides para multer, glob, picomatch y tmp: cuatro remediaciones de "
        "seguridad. pnpm >= 10 dejo de leer ese campo y lo dice al ejecutarse: '[WARN] The \"pnpm\" field "
        "in package.json is no longer read by pnpm. The following keys were ignored: \"pnpm.overrides\"'. "
        "Hoy no hay exposicion: packageManager fija pnpm@9.12.0, corepack lo respeta (verificado: pnpm "
        "--version dentro del repositorio devuelve 9.12.0) y el lockfile ya lleva los overrides aplicados "
        "(multer 2.3.0, glob 10.5.0, tmp 0.2.7). El riesgo es futuro y silencioso: el dia que se suba "
        "pnpm —que hace falta para VT-SAST-010— y se regenere el lockfile, las cuatro remediaciones "
        "desaparecen sin que nada falle."
    ),
    "source": "No aplica.",
    "sink": "Resolucion de dependencias.",
    "flow": "Subir pnpm a >=10 -> pnpm install regenera el lockfile -> overrides ignorados -> vuelven las versiones vulnerables de multer/glob/picomatch/tmp.",
    "evidence": {
        "command": "pnpm audit (stderr) / pnpm --version",
        "output": "[WARN] The \"pnpm\" field in package.json is no longer read by pnpm. The following keys were ignored: \"pnpm.overrides\".\npnpm --version dentro del repositorio -> 9.12.0 (corepack respeta packageManager)",
        "lockfile_state": "pnpm-lock.yaml conserva la seccion overrides y las versiones corregidas: la exposicion NO es actual."
    },
    "preconditions": ["Subir pnpm a >= 10 y regenerar el lockfile."],
    "impact": "Reaparicion silenciosa de cuatro vulnerabilidades ya remediadas.",
    "likelihood": "MEDIA — subir pnpm es justo lo que hace falta para aplicar VT-SAST-010.",
    "existing_controls": ["packageManager fija pnpm@9.12.0 y corepack lo respeta.", "El lockfile versionado conserva las versiones corregidas."],
    "recommendation": [
        "Mover overrides a pnpm-workspace.yaml, que es su nuevo sitio, ANTES de subir de version. Hacerlo en el mismo cambio que VT-SAST-010.",
        "Anadir a la puerta local una comprobacion de que las cuatro versiones corregidas siguen en el lockfile. Una remediacion que puede desaparecer en silencio necesita algo que la vigile."
    ],
    "fix_example": "# pnpm-workspace.yaml\noverrides:\n  multer@<2.3.0: \">=2.3.0\"\n  glob@>=10.2.0 <10.5.0: \">=10.5.0 <11\"\n  picomatch@>=4.0.0 <4.0.4: \">=4.0.4 <5\"\n  tmp@<0.2.6: \">=0.2.6\"",
    "tool": ["pnpm audit (aviso de la propia herramienta)"],
    "validation_status": "CONFIRMADO (la condicion). NO EXPLOTABLE HOY (el lockfile y corepack lo contienen).",
    "cvss": {"version": "4.0", "vector": "no aplicable", "band": "LOW",
             "score_note": "Riesgo latente de regresion, no vulnerabilidad activa. Se registra porque el modo de fallar es no hacer ruido."},
})

F.append({
    "id": "VT-SAST-013",
    "title": "La CSP de la API permite style-src 'unsafe-inline'",
    "severity": "INFO",
    "confidence": "HIGH",
    "cwe": ["CWE-693: Protection Mechanism Failure"],
    "owasp": ["A05:2021 Security Misconfiguration"],
    "file": "apps/api/src/main.ts",
    "lines": [116],
    "component": "helmet en la API NestJS",
    "description_technical": (
        "styleSrc incluye 'unsafe-inline'. Sobre la API el efecto practico es nulo: responde JSON, no "
        "documentos que el navegador renderice con estilos. Se registra porque esta CSP es la plantilla "
        "natural de la que va a salir la del frontend (VT-SAST-005), y ahi 'unsafe-inline' si tendria "
        "consecuencia. scriptSrc esta correctamente en 'self', sin unsafe-inline ni unsafe-eval."
    ),
    "source": "No aplica.",
    "sink": "Cabecera Content-Security-Policy de respuestas JSON.",
    "flow": "No hay flujo explotable: la API no sirve HTML.",
    "evidence": {"command": "sed -n '113,120p' apps/api/src/main.ts",
                 "output": "contentSecurityPolicy: { directives: { defaultSrc: [\"'self'\"], styleSrc: [\"'self'\", \"'unsafe-inline'\"], scriptSrc: [\"'self'\"], imgSrc: [\"'self'\", 'data:', 'https:'] } }"},
    "preconditions": ["Que la API sirviera HTML, cosa que hoy no hace."],
    "impact": "Ninguno hoy.",
    "likelihood": "N/A.",
    "existing_controls": ["scriptSrc en 'self'.", "La API no renderiza documentos."],
    "recommendation": ["Al escribir la CSP del frontend, no arrastrar 'unsafe-inline': resolver el script de apariencia con nonce."],
    "fix_example": "styleSrc: [\"'self'\", `'nonce-${nonce}'`]",
    "tool": ["revision manual (HITL)"],
    "validation_status": "CONFIRMADO (la configuracion). SIN IMPACTO en el componente actual.",
    "cvss": {"version": "4.0", "vector": "no aplicable", "band": "INFO", "score_note": "Sin impacto medible en el componente donde esta configurada."},
})

REFUTED = [
    {"hypothesis": "Inyeccion SQL por interpolacion de nombres de tabla y clausulas WHERE",
     "sites": ["apps/api/src/controllers/audit.controller.ts:84", "apps/api/src/modules/matching/match.service.ts:96",
               "apps/api/src/modules/funding/funding.service.ts:319", "apps/api/src/modules/meetings/meeting.service.ts:147,207",
               "apps/api/src/modules/needs/need.service.ts:246,274", "apps/api/src/modules/projects/project.service.ts:171,197",
               "apps/api/src/db/admin-membership.repository.ts:194"],
     "why_rejected": "Los identificadores interpolados nunca provienen de entrada de usuario. En audit.controller.ts salen de un mapa cerrado TABLA[subjectType] con 'if (!tabla) return false'. En match.service.ts el parametro esta tipado como union literal de dos tablas. Los constructores de WHERE (condicionesDeListado, dondeDeProyecto) solo concatenan fragmentos con marcadores $1..$n; los valores van SIEMPRE parametrizados y el filtro 'status' se valida contra el enum ESTADOS_DE_NECESIDAD antes de usarse.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Inyeccion de formulas en la exportacion CSV (CWE-1236)",
     "sites": ["apps/api/src/modules/exports/export.service.ts"],
     "why_rejected": "Ya esta neutralizada: ARRANQUES_PELIGROSOS = ['=', '+', '-', '@', TAB, CR] y se antepone comilla simple. Ademas hay comillado RFC 4180 correcto con duplicado de comillas.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Open redirect via el parametro redirect_to",
     "sites": ["apps/web/src/middleware.ts:62", "apps/web/src/app/login/page.tsx:153", "apps/api/src/modules/auth/auth.controller.ts:101", "apps/api/src/auth/auth.service.ts:72"],
     "why_rejected": "Validado en tres capas independientes. rutaInterna (login/page.tsx:75) y rutaInternaSegura (auth.service.ts:72) exigen que empiece por '/', rechazan '//' y rechazan '\\'. El controlador de modules/auth anade el rechazo de todo caracter por debajo de 0x20, que cierra la particion de cabecera. Se intento construir un destino externo y no hay forma con esas tres condiciones.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "SSRF en el proxy BFF /api/v1/[...path]",
     "sites": ["apps/web/src/app/api/v1/[...path]/route.ts"],
     "why_rejected": "El origen sale exclusivamente de API_ORIGIN / NEXT_PUBLIC_API_BASE_URL (entorno, no peticion) y los segmentos de ruta pasan por encodeURIComponent antes de unirse, lo que impide salirse del host o inyectar '..'. redirect: 'manual' evita seguir redirecciones del upstream.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "SSRF en el adaptador de Gemini",
     "sites": ["apps/api/src/modules/ai/gemini.adapter.ts:184"],
     "why_rejected": "Host literal y fijo (generativelanguage.googleapis.com); lo unico variable es el nombre del modelo, que va por encodeURIComponent. Ademas existe AI_KILL_SWITCH y el envio exige declaracion explicita (GEMINI_ACEPTO_USO_DE_DATOS).",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Confusion de algoritmo en la verificacion del id_token (alg:none / HS256 con el client_secret)",
     "sites": ["apps/api/src/auth/id-token.ts:85"],
     "why_rejected": "Lista blanca explicita de algoritmos antes de verificar; el propio codigo documenta que 'alg: none' y HS256 quedan fuera. Se validan ademas iss, aud, azp cuando hay varias audiencias, y nonce. Las claves salen de JWKS remoto.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Condicion de carrera en el reclamo de administrador de plataforma (dos reclamos simultaneos)",
     "sites": ["apps/api/src/db/platform-admin.repository.ts:34-54"],
     "why_rejected": "pg_advisory_lock sobre una clave fija mas INSERT ... SELECT WHERE NOT EXISTS en la misma conexion. La carrera no existe. El hueco real de este endpoint es de autorizacion, no de concurrencia, y se registra aparte como VT-SAST-006.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "XSS via dangerouslySetInnerHTML en el layout",
     "sites": ["apps/web/src/app/layout.tsx:101"],
     "why_rejected": "El contenido es APPEARANCE_BOOT_SCRIPT, una constante estatica exportada por @vt/ui. No hay dato de usuario en el flujo. Lo que si deja es una dependencia de script inline que condiciona la CSP futura (anotado en VT-SAST-005).",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Inyeccion de formato / prototype pollution / postMessage con comodin (26 coincidencias semgrep)",
     "sites": ["docs/design/referencias/support.js", "specs/001-vs01-ui/design/support.js", "specs/001-vs01-ui/handoff/referencias/support.js", "apps/api/src/stress.test.ts", "specs/001-vs01-ui/design/capturar-referencia.mjs"],
     "why_rejected": "Ninguno de esos archivos se empaqueta ni se sirve. support.js es un runtime de referencia de diseno que vive en documentacion (tres copias del mismo archivo, de ahi la repeticion), y stress.test.ts es una prueba de carga. Sin superficie en produccion.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Uso de rutas de fichero no literales (7 avisos de eslint-plugin-security)",
     "sites": ["apps/api/src/test-setup.ts:23,24", "apps/web/e2e/axe.ts:44,51", "apps/web/e2e/modulo-a-gd1a.spec.ts:604", "apps/web/src/__tests__/smoke.test.ts:28", "apps/web/e2e/m13-financiamiento.spec.ts:219"],
     "why_rejected": "Los siete estan en codigo de prueba o de arnes e2e, fuera del alcance de hallazgos de esta evaluacion. Ninguno en codigo de produccion. ESLint reporta 0 errores y 7 avisos en total.",
     "status": "FALSO POSITIVO"},
    {"hypothesis": "Credenciales AKIA / ghp_ / clave privada RSA en el historial de git",
     "sites": ["docs/operaciones/SECRETO-FILTRADO.md", "scripts/check-secretos.mjs", "scripts/pruebas/check-secretos.test.mjs", "vinculaterritorio-repo/apps/web/playwright-report/index.html"],
     "why_rejected": "Las coincidencias son los PATRONES que la propia puerta de secretos busca, mas sus casos de prueba, mas una cadena dentro de un informe generado de Playwright. Ningun valor de credencial real.",
     "status": "FALSO POSITIVO"},
]

LIMITATIONS = [
    "FALLO DE HERRAMIENTA, corregido y documentado. La primera ejecucion del modulo 40_sast_analysis de CHSecurity devolvio 'PASS - No se encontraron vulnerabilidades. Engines: certengine-regex', mas '0 rutas, 0 middlewares' y '0 dependencias auditadas'. Ese PASS no era un resultado: el modulo invoca el binario como 'semgrep' a secas (framework/sast_core.py:1062) y no lo encontro en el PATH del subproceso, asi que degrado al motor de expresiones regulares y reporto verde sin declarar la degradacion. Con el directorio .venv/Scripts en el PATH la segunda ejecucion si uso 'Semgrep OSS' y produjo 7 hallazgos agregados. Un control que puede pasar porque su motor no arranco es un control que no protege; se deja escrito para que el proximo que lo corra lo sepa.",
    "El modulo de CHSecurity asigna severidad y CVSS a partir del NOMBRE de la regla, no del contexto. Ejemplos medidos en su salida: clasifica 'critico' con CVSS 9.0 la ausencia de USER en el Dockerfile, y 'alto' con 7.5 tres coincidencias de prototype pollution que estan en un runtime de referencia de diseno dentro de docs/ y specs/, que no se empaqueta ni se sirve. Las severidades de ESTE informe son las de la validacion manual, no las del modulo, y difieren a proposito. La salida cruda del modulo se conserva en proyectos/certificaciones/vinculaterritorio/resultados.json para que la diferencia sea auditable.",
    "No se dispone de CodeQL CLI: no hay analisis de flujo interprocedural con motor dedicado. El seguimiento source->sink de este informe proviene de semgrep y de revision manual, y esa es una cobertura menor.",
    "No se ejecuto ningun escaner de secretos dedicado (gitleaks, trufflehog): no estan instalados. La busqueda en el historial se hizo con git log -S sobre una lista acotada de formas, mas git grep sobre el arbol actual. Es una cobertura parcial y deliberadamente acotada.",
    "No se hizo DAST: ningun hallazgo esta confirmado por explotacion. Los marcados CONFIRMADO lo estan por lectura de codigo y comando reproducible, no por ejecucion.",
    "Los 62 archivos *.test.ts de apps/api/src se leyeron como controles compensatorios, no como objetivo de hallazgos.",
    "No se abrio el contenido de ningun archivo .env en disco: solo se verifico que no esten versionados.",
    "Ausencia de hallazgos no demuestra ausencia de vulnerabilidades.",
]

POSITIVE = [
    "PolicyGuard registrado como APP_GUARD global con cobertura medida de @RequirePolicy de 1:1 en 27 de 28 controladores (la excepcion se reporta como VT-SAST-006).",
    "Aislamiento multi-tenant con RLS real: SET ROLE vt_app_runtime por conexion y set_config('vt.organization_id', ..., true) LOCAL por transaccion. Sin esa llamada no pasa ninguna fila: falla cerrado, no en silencio. Hay pruebas dedicadas de fuga de GUC entre transacciones.",
    "Verificacion de id_token correcta: lista blanca de algoritmos, iss, aud, azp y nonce, con JWKS remoto.",
    "Sesiones con randomBytes(32) y almacenamiento del SHA-256, no del valor. Revocacion que corta la sesion viva al desactivar a la persona.",
    "CORS con lista de permitidos explicita y credentials:true; nunca origin:true. Lista construida desde APP_BASE_URL y CORS_ALLOWED_ORIGINS.",
    "Exportacion masiva con permiso propio separado del de lectura, tope de filas, neutralizacion de formulas CSV y bitacora en la MISMA transaccion que la lectura.",
    "Comparacion en tiempo constante (timingSafeEqual) en el secreto de acunacion de sesiones de prueba, y 404 en lugar de 403 cuando la ruta no esta configurada.",
    "Limitador de peticiones por identidad —no por IP— para no castigar a una oficina tras NAT, con limite por IP aparte en autenticacion.",
    "El repositorio documenta sus propios incidentes de seguridad (docs/operaciones/SECRETO-FILTRADO.md) con doctrina de rotacion correcta. VT-SAST-001 es un fallo de aplicacion de esa doctrina, no de la doctrina.",
]

counts = {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0, "INFO": 0}
for f in F:
    counts[f["severity"]] += 1

rejected_total = 26 + 7 + 8  # semgrep + eslint + hipotesis manuales

gate = "FAIL" if (counts["CRITICAL"] or counts["HIGH"]) else ("PASS WITH OBSERVATIONS" if (counts["MEDIUM"] or counts["LOW"]) else "PASS")

doc = {
    "report_id": "CH-SAST-2026-VT-001",
    "generated_at": datetime.datetime.now().astimezone().isoformat(),
    "generated_by": "CHSecurity — evaluacion SAST local (HITL)",
    "schema_note": "Artefacto DERIVADO de security/build_findings.py. No editar a mano: regenerar.",
    "baseline": BASELINE,
    "tools": TOOLS,
    "tools_unavailable": TOOLS_UNAVAILABLE,
    "scope": {
        "included": ["apps/api/src", "apps/web/src", "packages/auth/src", "packages/contracts/src", "packages/ui/src",
                      "db/migrations", "db/seeds", "scripts/", "infra/", "Dockerfile*", "docker-compose*.yml",
                      "postgres-init/", ".githooks/", "configuracion json/yaml", "historial git local (secretos)"],
        "excluded": ["node_modules/", "dist/", ".next/", ".turbo/", "test-results/", ".vercel/", ".tmp/",
                      "binarios (png, woff2, docx, xlsx)", "contenido de archivos .env en disco",
                      "DAST y cualquier prueba contra infraestructura desplegada", "GitHub Actions / CI remoto"],
        "tests_note": "Los *.test.ts y apps/web/e2e se leyeron como controles compensatorios; no generan hallazgos."
    },
    "summary": {
        "critical": counts["CRITICAL"], "high": counts["HIGH"], "medium": counts["MEDIUM"],
        "low": counts["LOW"], "info": counts["INFO"], "total": len(F),
        "false_positives_rejected": rejected_total,
        "false_positives_breakdown": {"semgrep": 26, "eslint": 7, "hipotesis_manuales_refutadas": 8},
        "raw_tool_results_before_dedup": 33 + 7 + 12,
        "security_gate": gate
    },
    "gate_rationale": (
        "FAIL. Hay un hallazgo HIGH confirmado (VT-SAST-001) que no esta mitigado: la mitigacion que "
        "existiria —rotar la credencial— no se ha ejecutado, y limpiar el archivo no la sustituye. "
        "La puerta mide el estado del codigo en el commit ad9390ae con el alcance y la metodologia "
        "declarados; no es una garantia de seguridad."
    ),
    "findings": F,
    "refuted": REFUTED,
    "limitations": LIMITATIONS,
    "positive_observations": POSITIVE,
}

import io
with io.open("SAST_FINDINGS.json", "w", encoding="utf-8") as fh:
    json.dump(doc, fh, ensure_ascii=False, indent=2)

print(f"OK  findings={len(F)}  gate={gate}")
print(f"    critical={counts['CRITICAL']} high={counts['HIGH']} medium={counts['MEDIUM']} low={counts['LOW']} info={counts['INFO']}")
print(f"    falsos positivos rechazados={rejected_total}  refutaciones documentadas={len(REFUTED)}")
