-- consulta-335-paso-0.sql — paso 0 de las migraciones 0102 a 0106 (#335), de
-- la 0107 (#374), de la 0108 (#375), de la 0109 y la 0110 (#377) y de la
-- 0111 (#314 grupo 2), de la 0112 (#355), de la 0113 (#388), de la 0114
-- (#314 grupo 4c), de la 0115 (#391), de la 0116 (#331), de la 0117 (#332) y de
-- la 0118 (#314 grupo 2, D-20.1), en SÓLO LECTURA. Lo pide el acta del concilio del 15-10-2026 (I-25, §2): se mide
-- en producción ANTES de aplicar, y el resultado se anota en el LEDGER.
--
-- Cómo se corre: como superusuario (ve todo, sin RLS), contra la base `vt` de
-- producción —confirma host y base: la instancia tiene también `postgres` y
-- `railway`—, o contra la copia del ensayo:
--
--   psql "<url del superusuario>/vt" -X -v ON_ERROR_STOP=1 -f docs/operaciones/consulta-335-paso-0.sql
--
-- Sólo como superusuario (o un rol con BYPASSRLS): con otro rol se detiene con
-- ERROR en la primera consulta, en vez de dar ceros.
--
-- Abre una transacción READ ONLY y termina en ROLLBACK: no escribe nada. Sólo
-- saca identificadores y recuentos, nunca títulos ni textos (pueden llevar
-- datos personales).
--
-- Qué tiene que salir para poder aplicar:
--   D1, D2, D3: 0. Si no, la 0102, la 0103 o la 0104 abortan nombrando las filas.
--   D5: `cruzadas` 0 en las cinco tablas (las huérfanas no abortan, I-20).
--   D6: el propietario de need y challenge, para saber si migrar.mjs puede
--       aplicarlas como vt_migrator o van a mano (runbook, §4.2); las columnas
--       de need, que tienen que ser exactamente las catorce que clasifica la
--       0106; y quién concedió qué: una concesión de OTRO rol que no sea el
--       propietario (columna `concedio`), o una de escritura a PUBLIC, o una
--       directa a vt_app o a otro miembro de vt_app_runtime, hace abortar la
--       postcondición de la 0106 aunque se aplique como superusuario: se
--       revoca antes, a mano, quien la concedió. Y en «actúan como
--       vt_app_runtime», `puerta_del_propietario` false en todas las filas: un
--       rol de login miembro del propietario, superusuario o con BYPASSRLS (A8)
--       también la hace abortar, y es un error de configuración que se corrige
--       antes (REVOKE de la membresía o ALTER ROLE), no en la ventana.
--   D7: `cruzados` 0 en cada tipo de sujeto de file_asset (0107, #374; los
--       huérfanos no abortan, I-20); `el_medido` true en los DOS CHECK
--       (`file_asset_subject_type_check` y `file_asset_un_solo_dueno`); y las
--       siete tablas que toca la 0107 con propietario conocido, RLS habilitada
--       y forzada. Una deriva aquí aborta la 0107 dentro de la ventana: se ve
--       antes.
--   D8: `cruzados` 0 en entregables y en ítems de postulación (0108, #375:
--       el documento apuntado es de otra organización; no hay huérfanos: la
--       clave llana lo impide); `el_medido` true en las tres claves de partida
--       (`deliverable_evidence_file_id_fkey`, `funding_application_item_file_id_fkey`,
--       `file_asset_pkey`); y las cuatro tablas que toca la 0108 con
--       propietario conocido, RLS habilitada y forzada. «Entregables en un
--       proyecto de otra organización» es informativo: la 0108 no lo mira y no
--       aborta por ello (otra barrera, fuera de #375). También informativos:
--       entregables e ítems que apuntan a un documento de NECESIDAD (si hay,
--       mover esa necesidad de organización aborta; lo decide el dueño), y
--       filas y tamaño de `file_asset`, para estimar cuánto dura la clave
--       única bajo ACCESS EXCLUSIVE.
--   D9: `cruzados` 0 en hitos, entregables y riesgos (0109, #377: el hijo es
--       de otra organización que su proyecto; no hay huérfanos: la clave
--       llana lo impide); `el_medido` true en las cuatro claves de partida
--       (`milestone_project_id_fkey`, `deliverable_project_id_fkey`,
--       `project_risk_project_id_fkey`, `project_pkey`) y en las siete
--       columnas NOT NULL de la clave; y las cuatro tablas que toca la 0109
--       (`project`, `milestone`, `deliverable`, `project_risk`) con
--       propietario conocido, RLS habilitada y forzada. Para la 0110 (I-28):
--       `cruzados` 0 en convenios y postulaciones que enlazan un proyecto de
--       otra organización (no abortan la 0109, sí la 0110), `el_medido` true
--       en sus tres claves llanas de partida y en sus dos políticas de la
--       0084, y las cuatro tablas que toca (`project`, `funding_application`,
--       `agreement`, `agreement_project`) con RLS habilitada y forzada. Y
--       filas y tamaño de `project`, para estimar la clave única bajo ACCESS
--       EXCLUSIVE.
--   D10: 0111 (#314 g2, I-30): `violadoras` 0 en las dos (postulaciones
--       seleccionadas por una identidad sin membresía en la organización que
--       publica, y registradas por una sin membresía en la organización
--       postulante); `el_medido` true en la política
--       `internship_application_partes` (única: `politicas` = 1), en las trece
--       columnas, en los dos CHECK y en la clave de la oportunidad;
--       `disparadores` 0 (ninguno de usuario en internship_application); y
--       `internship_application`, `internship_opportunity` y `membership` con
--       propietario conocido, RLS habilitada y forzada. Informativo: cuántas
--       postulaciones hay por estado y cuántas membresías (la 0111 bloquea
--       `membership` mientras cuenta).
--   D11: 0112 (#355, I-29): `regional_observation` NO existe todavía
--       (`existe` false) y nada lleva ya los nombres que la 0112 crea
--       (`ocupados` 0); `need` con propietario conocido, RLS habilitada y
--       forzada; `organization` SIN RLS (la regla la lee como quien consulta);
--       `el_medido` true en `need_tenant_isolation` (la de la 0003).
--       Informativo: organismos del Estado por región declarada (los candidatos
--       a observar; la 0112 no marca a ninguno: ese alta es del dueño).
--   D12: 0113 (#388): quién tiene qué privilegio sobre `organization`, de
--       tabla y por columna, y quién lo concedió (`concedio` tiene que ser el
--       propietario: lo que concedió otro, el propietario no lo revoca); las
--       columnas de `organization` (exactamente las trece que la 0113
--       clasifica); `organization` SIN RLS; sus disparadores de usuario (sólo
--       los de la 0085 y la 0112: `desconocidos` 0); nadie lleva ya el nombre
--       que la 0113 crea (`ocupados` 0); y `vt_app_runtime` y quien actúa como
--       él sin superusuario, BYPASSRLS ni membresía del propietario
--       (`puerta_del_propietario` false en todas las filas).
--   D13: 0116 (#331, I-10/I-34): la 0112 aplicada y exacta
--       (`vt_empresas_que_observa` con el md5 de su cuerpo: `el_medido` true);
--       nadie lleva ya el nombre que crea (`ocupados` 0: si es 1, la 0116 la
--       reemplaza); las dos políticas por las que la función cuenta con el
--       inquilino de la dueña, exactas (`el_medido` true); propietario y RLS de
--       `challenge`, `match_candidate`, `collaboration_invitation` y
--       `regional_observation` (habilitada y forzada) y `organization` (sin
--       RLS). Informativo: relaciones de observación vigentes y desafíos
--       publicados o cerrados con invitación (lo que se contaría).
--   D14: 0115 (#391, I-32): la función del disparador de `organization`,
--       exactamente la de la 0113 o ya la de la 0115 (`el_medido` true);
--       sus disparadores de usuario, los tres conocidos (`desconocidos` 0);
--       las políticas de `organization_cobertura`, sólo las de la 0062 o ya
--       las de la 0115 (`desconocidas` 0); quién tiene qué privilegio sobre
--       la cobertura y quién lo concedió (`concedio` el propietario; SELECT,
--       INSERT y DELETE a vt_app_runtime, ni UPDATE ni TRUNCATE, nada de
--       escritura a PUBLIC); propietario y RLS (`organization` sin RLS,
--       `organization_cobertura` habilitada y forzada). Informativos: cuántas
--       organizaciones tienen comuna, cuántas declaran cobertura y con
--       cuántas filas, y cuántos eventos `OrganizationUpdated` y
--       `OrganizationCoverageSet` hizo quien NO administra la plataforma (lo
--       ya escrito por una organización no lo corrige la 0115).
--   D15: 0117 (#332 pieza C, I-11 y propuesta I-35): la 0112 aplicada y
--       exacta (`vt_empresas_que_observa`, `el_medido` true); nadie lleva ya
--       el nombre que crea (`ocupados` 0: si es 1, la 0117 la reemplaza);
--       `need_tenant_isolation` y `challenge_tenant_isolation`, exactas
--       (`el_medido` true); `need.commune_cut` (la 0069) y
--       `vt_alcance_de_plataforma` (la 0075) presentes; propietario y RLS de
--       `need`, `challenge` y `regional_observation` (habilitada y forzada) y
--       de `organization`, `comuna` y `region` (sin RLS). Informativos:
--       relaciones vigentes y su región resuelta en el catálogo (una que no
--       se resuelve sólo verá «sin ubicar»), y necesidades de empresas de los
--       últimos 12 meses con y sin comuna.
--   D16: 0114 (#314 g4c, I-31): `indicator_definition` y `auth_event` con
--       propietario conocido; `indicator_definition` con RLS habilitada y
--       forzada y su política de lectura de la 0079 exacta; un solo disparador de
--       usuario (el de la 0032) con el cuerpo de la 0032 (`el_medido` true, o
--       `ya_0114` true si la 0114 ya está); las diecisiete columnas
--       (`el_medido` true); el CHECK de `auth_event` de la 0076 (`el_medido`
--       true, o `ya_0114`). Informativo, no aborta (lo pide el acta de I-31):
--       cuántas FIRMADAS carecen de alguna de las cuatro piezas (denominador,
--       exclusiones, frescura, fuente) y sus códigos; cuántas RETIRADAS hay, con
--       y sin firma; y cuántas filas tiene `auth_event`, para estimar cuánto
--       dura el ACCESS EXCLUSIVE que toma la 0114 al cambiar su CHECK.
--   D17: 0118 (#314 g2, D-20.1): `internship_application` con propietario
--       conocido, RLS habilitada y forzada; la política de la 0019 única y
--       exacta (`el_medido` true, `politicas` 1); las trece columnas de la 0111
--       (`el_medido` true, o `ya_0118` true si la 0118 ya está); un solo
--       disparador de usuario, el de la 0111, con el cuerpo de la 0111
--       (`el_medido` true, o `ya_0118`); la UNIQUE `internship_application_unica`
--       de la 0019 exacta; y nada lleva ya los nombres que la 0118 crea
--       (`ocupados` 0, salvo que `ya_0118`). Informativo, no aborta:
--       postulaciones por estado y sin persona (`applicant_person_id` NULL;
--       con la 0111 tiene que ser 0), para estimar cuánto dura el ACCESS
--       EXCLUSIVE de la 0118 al añadir la columna y validar dos CHECK.
BEGIN READ ONLY;
-- Sin superusuario ni BYPASSRLS, la RLS forzada esconde filas y cada recuento
-- sale 0 sin error: un «0 cruzados» falso (CONTRA de #377, H-2). Con
-- `row_security = off`, lo que la RLS filtraría da ERROR y el guion se para en
-- la primera consulta.
SET LOCAL row_security = off;
-- 0102 (D1): desafíos colgados de una necesidad de OTRA organización. Tiene que salir 0.
SELECT 'D1 desafíos cruzados' AS que, count(*) AS n
  FROM challenge c JOIN need n ON n.id = c.need_id
 WHERE n.organization_id <> c.organization_id;
-- 0103 (D2): necesidades con más de un desafío. Tiene que salir 0.
SELECT 'D2 necesidades con dos desafíos' AS que, count(*) AS n
  FROM (SELECT need_id FROM challenge WHERE need_id IS NOT NULL GROUP BY need_id HAVING count(*) > 1) x;
-- 0104 (D3): documentos de una necesidad de OTRA organización. Tiene que salir 0.
SELECT 'D3 documentos cruzados' AS que, count(*) AS n
  FROM file_asset f JOIN need n ON n.id = f.need_id
 WHERE n.organization_id <> f.organization_id;
-- 0105 (D5): historia que nombra la necesidad de OTRA organización, por tabla. Tiene que salir 0.
WITH ref AS (
  SELECT 'audit_event'::text AS tabla, e.organization_id, e.subject_id AS need_id FROM audit_event e
   WHERE lower(regexp_replace(e.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND e.subject_id IS NOT NULL
  UNION ALL SELECT 'ai_interaction', i.organization_id, i.subject_id FROM ai_interaction i
   WHERE lower(regexp_replace(i.subject_type, '[[:space:][:cntrl:]\u00a0\u200b\ufeff]', '', 'g')) = 'need' AND i.subject_id IS NOT NULL
  UNION ALL SELECT 'field_origin', f.organization_id, f.subject_id FROM field_origin f WHERE f.subject_type = 'need'
  UNION ALL SELECT 'meeting', m.organization_id, m.subject_id FROM meeting m WHERE m.subject_type = 'need' AND m.subject_id IS NOT NULL
  UNION ALL SELECT 'knowledge_asset', k.organization_id, k.source_id FROM knowledge_asset k WHERE k.source_type = 'need' AND k.source_id IS NOT NULL
)
SELECT 'D5 historia ' || r.tabla AS que,
       count(*) FILTER (WHERE n.id IS NOT NULL AND n.organization_id <> r.organization_id) AS cruzadas,
       count(*) FILTER (WHERE n.id IS NULL) AS huerfanas_no_abortan
  FROM ref r LEFT JOIN need n ON n.id = r.need_id GROUP BY r.tabla ORDER BY 1;
-- 0106 (D6): dueños, columnas y privilegios de need y challenge.
SELECT 'D6 dueño' AS que, c.relname, pg_get_userbyid(c.relowner) AS propietario, c.relforcerowsecurity AS forzada
  FROM pg_class c WHERE c.oid IN ('public.need'::regclass, 'public.challenge'::regclass);
SELECT 'D6 columnas de need' AS que, string_agg(attname, ', ' ORDER BY attnum) AS columnas
  FROM pg_attribute WHERE attrelid = 'public.need'::regclass AND attnum > 0 AND NOT attisdropped;
SELECT 'D6 concesiones' AS que, c.relname, COALESCE(pg_get_userbyid(NULLIF(e.grantee, 0)), 'PUBLIC') AS a_quien,
       pg_get_userbyid(e.grantor) AS concedio, e.privilege_type, e.is_grantable
  FROM pg_class c, aclexplode(c.relacl) e
 WHERE c.oid IN ('public.need'::regclass, 'public.challenge'::regclass)
   AND pg_get_userbyid(e.grantee) IS DISTINCT FROM pg_get_userbyid(c.relowner)
 ORDER BY 2, 3, 5;
SELECT 'D6 concesiones por columna' AS que, a.attname, COALESCE(pg_get_userbyid(NULLIF(e.grantee, 0)), 'PUBLIC') AS a_quien,
       pg_get_userbyid(e.grantor) AS concedio, e.privilege_type
  FROM pg_attribute a, aclexplode(a.attacl) e
 WHERE a.attrelid = 'public.need'::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY 2, 3, 5;
-- D6 (A8): vt_app_runtime y todo rol que actúa como él (el de login del API,
-- vt_app; `pool.ts` sigue como ese rol si falla el SET ROLE). Ninguno puede ser
-- superusuario, tener BYPASSRLS ni ser miembro del propietario de need o
-- challenge: `puerta_del_propietario` tiene que salir false en todas las filas.
WITH RECURSIVE miembros(oid) AS (
  SELECT oid FROM pg_roles WHERE rolname = 'vt_app_runtime'
  UNION
  SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
), duenos AS (
  SELECT relowner AS oid FROM pg_class WHERE oid IN ('public.need'::regclass, 'public.challenge'::regclass)
)
SELECT 'D6 actúan como vt_app_runtime' AS que, r.rolname, r.rolsuper, r.rolbypassrls,
       EXISTS (SELECT 1 FROM duenos d WHERE pg_has_role(r.oid, d.oid, 'MEMBER')) AS miembro_del_propietario,
       (r.rolsuper OR r.rolbypassrls OR EXISTS (SELECT 1 FROM duenos d WHERE pg_has_role(r.oid, d.oid, 'MEMBER')))
         AND r.oid NOT IN (SELECT oid FROM duenos) AS puerta_del_propietario
  FROM miembros m JOIN pg_roles r ON r.oid = m.oid ORDER BY r.rolname;
-- 0107 (D7, #374): documentos cuyo sujeto polimórfico (challenge, meeting,
-- project, agreement, funding_application_item) es de OTRA organización, por
-- tipo. `cruzados` tiene que salir 0 en todos; los huérfanos no abortan (I-20).
WITH ref AS (
  SELECT f.subject_type AS tipo, f.organization_id,
         CASE f.subject_type
           WHEN 'challenge' THEN (SELECT s.organization_id FROM challenge s WHERE s.id = f.subject_id)
           WHEN 'meeting'   THEN (SELECT s.organization_id FROM meeting s   WHERE s.id = f.subject_id)
           WHEN 'project'   THEN (SELECT s.organization_id FROM project s   WHERE s.id = f.subject_id)
           WHEN 'agreement' THEN (SELECT s.organization_id FROM agreement s WHERE s.id = f.subject_id)
           WHEN 'funding_application_item' THEN
             (SELECT a.organization_id FROM funding_application_item i
                JOIN funding_application a ON a.id = i.application_id WHERE i.id = f.subject_id)
         END AS org_sujeto
    FROM file_asset f WHERE f.subject_type IS NOT NULL
)
SELECT 'D7 documentos con sujeto ' || r.tipo AS que,
       count(*) FILTER (WHERE r.org_sujeto IS NOT NULL AND r.org_sujeto <> r.organization_id) AS cruzados,
       count(*) FILTER (WHERE r.org_sujeto IS NULL) AS huerfanos_no_abortan,
       count(*) AS total
  FROM ref r GROUP BY r.tipo ORDER BY 1;
-- D7: los dos CHECK de file_asset tienen que ser exactamente los que fija la
-- 0107 (paso 0 y postcondición); si no, aborta. `el_medido` true en las dos filas,
-- y que salgan las dos (una que falte tampoco vale).
SELECT 'D7 CHECK ' || e.nombre AS que,
       COALESCE(pg_get_constraintdef(k.oid) = e.definicion, false) AS el_medido
  FROM (VALUES
          ('file_asset_subject_type_check',
           'CHECK (((subject_type IS NULL) OR (subject_type = ANY (ARRAY[''meeting''::text, ''project''::text, ''challenge''::text, ''agreement''::text, ''funding_application_item''::text]))))'),
          ('file_asset_un_solo_dueno',
           'CHECK ((((need_id IS NOT NULL) AND (subject_type IS NULL) AND (subject_id IS NULL)) OR ((need_id IS NULL) AND (subject_type IS NOT NULL) AND (subject_id IS NOT NULL))))')
       ) AS e(nombre, definicion)
  LEFT JOIN pg_constraint k ON k.conrelid = 'public.file_asset'::regclass AND k.conname = e.nombre
 ORDER BY 1;
-- D7: propietario y RLS de las siete tablas que la 0107 bloquea y desfuerza.
-- Tienen que salir las siete, con `habilitada` y `forzada` true; si el
-- propietario no es vt_migrator, la 0107 va a mano como superusuario (§4.2).
SELECT 'D7 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('file_asset'), ('challenge'), ('meeting'), ('project'), ('agreement'),
               ('funding_application'), ('funding_application_item')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
-- 0108 (D8, #375): entregables e ítems de postulación que apuntan a un
-- documento de OTRA organización. `cruzados` tiene que salir 0 en los dos.
SELECT 'D8 entregables con evidencia' AS que,
       count(*) FILTER (WHERE f.organization_id <> d.organization_id) AS cruzados,
       count(*) AS total
  FROM deliverable d JOIN file_asset f ON f.id = d.evidence_file_id;
SELECT 'D8 ítems de postulación con documento' AS que,
       count(*) FILTER (WHERE f.organization_id <> a.organization_id) AS cruzados,
       count(*) AS total
  FROM funding_application_item i
  JOIN funding_application a ON a.id = i.application_id
  JOIN file_asset f ON f.id = i.file_id;
-- D8, informativo (no aborta la 0108): entregables cuya organización no es la
-- de su proyecto. Desde la 0109 (#377) sí aborta aquella: lo cuenta D9.
SELECT 'D8 entregables en un proyecto de otra organización (informativo)' AS que, count(*) AS n
  FROM deliverable d JOIN project p ON p.id = d.project_id
 WHERE p.organization_id <> d.organization_id;
-- D8, informativo (no aborta la 0108; #375 OBS-1 y OBS-2): entregables cuya
-- evidencia es un documento de NECESIDAD, e ítems de postulación que apuntan a
-- uno. Desde la 0108, mover esa necesidad de organización
-- (`mover-necesidad-de-organizacion.sql`) aborta: los entregables por la clave
-- `deliverable_evidencia_misma_organizacion` y los ítems por la comprobación
-- del guion. Qué se hace con ellos lo decide el dueño.
SELECT 'D8 entregables con evidencia de una necesidad (informativo)' AS que, count(*) AS n
  FROM deliverable d JOIN file_asset f ON f.id = d.evidence_file_id
 WHERE f.need_id IS NOT NULL;
SELECT 'D8 ítems con documento de una necesidad (informativo)' AS que, count(*) AS n
  FROM funding_application_item i JOIN file_asset f ON f.id = i.file_id
 WHERE f.need_id IS NOT NULL;
-- D8, para estimar la ventana: la 0108 construye `file_asset_id_org_unica`
-- bajo ACCESS EXCLUSIVE (nadie lee ni escribe documentos mientras tanto). El
-- índice lee (id, organization_id) de cada fila: cuenta filas y tamaño del
-- montón (sin TOAST, donde va `content`).
SELECT 'D8 tamaño de file_asset' AS que, count(*) AS filas,
       pg_relation_size('public.file_asset') AS bytes_monton,
       pg_size_pretty(pg_relation_size('public.file_asset')) AS monton
  FROM file_asset;
-- D8: las tres claves de partida tienen que ser exactamente las que exige el
-- paso 0 de la 0108. `el_medido` true en las tres, y que salgan las tres.
SELECT 'D8 clave ' || e.nombre AS que,
       COALESCE(pg_get_constraintdef(k.oid) = e.definicion, false) AS el_medido
  FROM (VALUES
          ('deliverable', 'deliverable_evidence_file_id_fkey', 'FOREIGN KEY (evidence_file_id) REFERENCES file_asset(id)'),
          ('funding_application_item', 'funding_application_item_file_id_fkey', 'FOREIGN KEY (file_id) REFERENCES file_asset(id)'),
          ('file_asset', 'file_asset_pkey', 'PRIMARY KEY (id)')
       ) AS e(tabla, nombre, definicion)
  LEFT JOIN pg_class c ON c.relname = e.tabla AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  LEFT JOIN pg_constraint k ON k.conrelid = c.oid AND k.conname = e.nombre
 ORDER BY 1;
-- D8: propietario y RLS de las cuatro tablas que la 0108 bloquea y desfuerza.
-- Tienen que salir las cuatro, con `habilitada` y `forzada` true; si el
-- propietario no es vt_migrator, la 0108 va a mano como superusuario (§4.2).
SELECT 'D8 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('file_asset'), ('deliverable'), ('funding_application'), ('funding_application_item')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
-- 0109 (D9, #377): hitos, entregables y riesgos de OTRA organización que su
-- proyecto. `cruzados` tiene que salir 0 en los tres.
SELECT 'D9 hitos' AS que, count(*) FILTER (WHERE p.organization_id <> h.organization_id) AS cruzados, count(*) AS total
  FROM milestone h JOIN project p ON p.id = h.project_id;
SELECT 'D9 entregables' AS que, count(*) FILTER (WHERE p.organization_id <> d.organization_id) AS cruzados, count(*) AS total
  FROM deliverable d JOIN project p ON p.id = d.project_id;
SELECT 'D9 riesgos' AS que, count(*) FILTER (WHERE p.organization_id <> r.organization_id) AS cruzados, count(*) AS total
  FROM project_risk r JOIN project p ON p.id = r.project_id;
-- D9, para la 0110 (I-28; no abortan la 0109, sí la 0110): convenios y
-- postulaciones que enlazan un proyecto de otra organización. `cruzados` tiene
-- que salir 0 en los dos.
SELECT 'D9 convenios con un proyecto de otra organización (0110)' AS que,
       count(*) FILTER (WHERE a.organization_id <> p.organization_id) AS cruzados, count(*) AS total
  FROM agreement_project ap JOIN agreement a ON a.id = ap.agreement_id JOIN project p ON p.id = ap.project_id;
SELECT 'D9 postulaciones con un proyecto de otra organización (0110)' AS que,
       count(*) FILTER (WHERE fa.organization_id <> p.organization_id) AS cruzados, count(*) AS total
  FROM funding_application fa JOIN project p ON p.id = fa.project_id;
-- D9, para la 0110: sus claves llanas de partida, las dos políticas de la
-- 0084 que recrea y la de lectura y la de desvincular, que exige intactas.
-- `el_medido` true en las siete, que salgan las siete, y `politicas` = 4.
SELECT 'D9 clave ' || e.nombre AS que,
       COALESCE(pg_get_constraintdef(k.oid) = e.definicion, false) AS el_medido
  FROM (VALUES
          ('funding_application', 'funding_application_project_id_fkey', 'FOREIGN KEY (project_id) REFERENCES project(id)'),
          ('agreement_project', 'agreement_project_project_id_fkey', 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE'),
          ('agreement_project', 'agreement_project_agreement_id_fkey', 'FOREIGN KEY (agreement_id) REFERENCES agreement(id) ON DELETE CASCADE')
       ) AS e(tabla, nombre, definicion)
  LEFT JOIN pg_class c ON c.relname = e.tabla AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  LEFT JOIN pg_constraint k ON k.conrelid = c.oid AND k.conname = e.nombre
 ORDER BY 1;
SELECT 'D9 política ' || e.nombre AS que,
       COALESCE(pg_get_expr(CASE e.campo WHEN 'check' THEN p.polwithcheck ELSE p.polqual END, p.polrelid) = e.esperado, false) AS el_medido
  FROM (VALUES
          ('agreement_project_lo_vincula_la_duena', 'check', '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org()))))'),
          ('agreement_project_lo_cambia_la_duena', 'check', '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org()))))'),
          ('agreement_project_lo_desvincula_la_duena', 'qual', '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE ((a.id = agreement_project.agreement_id) AND (a.organization_id = vt_current_org()))))'),
          ('agreement_project_se_lee_con_su_convenio', 'qual', '(EXISTS ( SELECT 1
   FROM agreement a
  WHERE (a.id = agreement_project.agreement_id)))')
       ) AS e(nombre, campo, esperado)
  LEFT JOIN pg_policy p ON p.polrelid = 'public.agreement_project'::regclass AND p.polname = e.nombre
 ORDER BY 1;
SELECT 'D9 políticas de agreement_project' AS que, count(*) AS politicas
  FROM pg_policy WHERE polrelid = 'public.agreement_project'::regclass;
SELECT 'D9 dueño (0110)' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('project'), ('funding_application'), ('agreement'), ('agreement_project')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
-- D9, para estimar la ventana: la 0109 construye `project_id_org_unica` bajo
-- ACCESS EXCLUSIVE (nadie lee ni escribe proyectos mientras tanto).
SELECT 'D9 tamaño de project' AS que, count(*) AS filas,
       pg_relation_size('public.project') AS bytes_monton,
       pg_size_pretty(pg_relation_size('public.project')) AS monton
  FROM project;
-- D9: las cuatro claves de partida tienen que ser exactamente las que exige el
-- paso 0 de la 0109. `el_medido` true en las cuatro, y que salgan las cuatro.
SELECT 'D9 clave ' || e.nombre AS que,
       COALESCE(pg_get_constraintdef(k.oid) = e.definicion, false) AS el_medido
  FROM (VALUES
          ('milestone', 'milestone_project_id_fkey', 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE'),
          ('deliverable', 'deliverable_project_id_fkey', 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE'),
          ('project_risk', 'project_risk_project_id_fkey', 'FOREIGN KEY (project_id) REFERENCES project(id) ON DELETE CASCADE'),
          ('project', 'project_pkey', 'PRIMARY KEY (id)')
       ) AS e(tabla, nombre, definicion)
  LEFT JOIN pg_class c ON c.relname = e.tabla AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  LEFT JOIN pg_constraint k ON k.conrelid = c.oid AND k.conname = e.nombre
 ORDER BY 1;
-- D9: las siete columnas de la clave, NOT NULL. `el_medido` true en las siete.
SELECT 'D9 columna ' || e.tabla || '.' || e.columna AS que, COALESCE(a.attnotnull, false) AS el_medido
  FROM (VALUES ('milestone', 'project_id'), ('milestone', 'organization_id'),
               ('deliverable', 'project_id'), ('deliverable', 'organization_id'),
               ('project_risk', 'project_id'), ('project_risk', 'organization_id'),
               ('project', 'organization_id')) AS e(tabla, columna)
  LEFT JOIN pg_class c ON c.relname = e.tabla AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = e.columna AND NOT a.attisdropped
 ORDER BY 1;
-- D9: propietario y RLS de las cuatro tablas que la 0109 bloquea y desfuerza.
-- Tienen que salir las cuatro, con `habilitada` y `forzada` true; si el
-- propietario no es vt_migrator, la 0109 va a mano como superusuario (§4.2).
SELECT 'D9 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('project'), ('milestone'), ('deliverable'), ('project_risk')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
-- 0111 (D10, #314 g2, I-30): lo que la 0111 cuenta y aborta. `violadoras`
-- tiene que salir 0 en las dos. Sólo identificadores salen en la 0111; aquí,
-- sólo recuentos.
SELECT 'D10 seleccionadas por quien no es de la organización que publica' AS que,
       count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM membership m
                                           WHERE m.vt_identity_id = a.selected_by
                                             AND m.organization_id = o.organization_id)) AS violadoras,
       count(*) AS total
  FROM internship_application a JOIN internship_opportunity o ON o.id = a.opportunity_id
 WHERE a.status = 'seleccionada';
SELECT 'D10 registradas por quien no es de la organización postulante' AS que,
       count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM membership m
                                           WHERE m.vt_identity_id = a.registered_by
                                             AND m.organization_id = a.applicant_organization_id)) AS violadoras,
       count(*) AS total
  FROM internship_application a
 WHERE a.registered_by IS NOT NULL;
SELECT 'D10 postulaciones por estado (informativo)' AS que, status, count(*) AS filas
  FROM internship_application GROUP BY status ORDER BY status;
SELECT 'D10 membresías (informativo: la 0111 bloquea membership)' AS que, count(*) AS filas FROM membership;
-- D10: la política de la 0019, única y exacta; las trece columnas; los dos
-- CHECK y la clave de la oportunidad. `el_medido` true en todas.
SELECT 'D10 política internship_application_partes' AS que,
       COALESCE(bool_and(p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                AND pg_get_expr(p.polqual, p.polrelid) = e.esperado
                AND pg_get_expr(p.polwithcheck, p.polrelid) = e.esperado), false) AS el_medido
  FROM (VALUES ('((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))')) AS e(esperado)
  LEFT JOIN pg_policy p ON p.polrelid = 'public.internship_application'::regclass
                       AND p.polname = 'internship_application_partes';
SELECT 'D10 políticas de internship_application' AS que, count(*) AS politicas
  FROM pg_policy WHERE polrelid = 'public.internship_application'::regclass;
SELECT 'D10 columnas de internship_application' AS que,
       COALESCE(string_agg(a.attname, ',' ORDER BY a.attnum)
         = 'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at', false) AS el_medido
  FROM pg_attribute a
 WHERE a.attrelid = 'public.internship_application'::regclass AND a.attnum > 0 AND NOT a.attisdropped;
SELECT 'D10 restricción ' || e.nombre AS que,
       COALESCE(pg_get_constraintdef(k.oid) = e.definicion, false) AS el_medido
  FROM (VALUES
          ('internship_application_status_check', 'CHECK ((status = ANY (ARRAY[''postulada''::text, ''seleccionada''::text, ''descartada''::text, ''retirada''::text])))'),
          ('internship_application_seleccion_humana', 'CHECK (((status = ''seleccionada''::text) = ((selected_by IS NOT NULL) AND (selected_at IS NOT NULL))))'),
          ('internship_application_opportunity_id_fkey', 'FOREIGN KEY (opportunity_id) REFERENCES internship_opportunity(id) ON DELETE CASCADE')
       ) AS e(nombre, definicion)
  LEFT JOIN pg_constraint k ON k.conrelid = 'public.internship_application'::regclass AND k.conname = e.nombre
 ORDER BY 1;
SELECT 'D10 disparadores de usuario en internship_application' AS que, count(*) AS disparadores
  FROM pg_trigger WHERE tgrelid = 'public.internship_application'::regclass AND NOT tgisinternal;
-- D10: propietario y RLS de las tres tablas que la 0111 bloquea y desfuerza.
-- Si alguna no es de vt_migrator, la 0111 va a mano como superusuario (§4.2).
SELECT 'D10 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('internship_application'), ('internship_opportunity'), ('membership')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
-- 0112 (D11, #355, I-29): lo que la 0112 exige antes de crear la relación.
SELECT 'D11 regional_observation' AS que, to_regclass('public.regional_observation') IS NOT NULL AS existe;
SELECT 'D11 nombres que crea la 0112' AS que,
       (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
          AND proname IN ('vt_empresas_que_observa', 'vt_regional_observation_valida'))
     + (SELECT count(*) FROM pg_policy WHERE polname = 'need_convertida_la_lee_quien_observa_su_region') AS ocupados;
SELECT 'D11 política need_tenant_isolation' AS que,
       COALESCE(bool_and(p.polcmd = '*' AND p.polpermissive
                AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
                AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())'), false) AS el_medido
  FROM pg_policy p WHERE p.polrelid = 'public.need'::regclass AND p.polname = 'need_tenant_isolation';
-- D11: propietario y RLS. `need` habilitada y forzada; `organization` sin RLS.
-- Si alguna no es de vt_migrator, la 0112 va a mano como superusuario (§4.2).
SELECT 'D11 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('need'), ('organization'), ('vt_identity')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
SELECT 'D11 organismos del Estado por región declarada (informativo)' AS que,
       COALESCE(NULLIF(btrim(region), ''), '(sin región)') AS region, count(*) AS organizaciones
  FROM organization WHERE kind = 'estado' GROUP BY 2 ORDER BY 2;
-- 0113 (D12, #388): quién escribe organization.
SELECT 'D12 dueño' AS que, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM pg_class c WHERE c.oid = 'public.organization'::regclass;
SELECT 'D12 columnas de organization' AS que, string_agg(attname, ', ' ORDER BY attnum) AS columnas, count(*) AS n
  FROM pg_attribute WHERE attrelid = 'public.organization'::regclass AND attnum > 0 AND NOT attisdropped;
SELECT 'D12 concesiones' AS que, COALESCE(pg_get_userbyid(NULLIF(e.grantee, 0)), 'PUBLIC') AS a_quien,
       pg_get_userbyid(e.grantor) AS concedio, e.privilege_type, e.is_grantable
  FROM pg_class c, aclexplode(c.relacl) e
 WHERE c.oid = 'public.organization'::regclass
   AND pg_get_userbyid(e.grantee) IS DISTINCT FROM pg_get_userbyid(c.relowner)
 ORDER BY 2, 4;
SELECT 'D12 concesiones por columna' AS que, a.attname, COALESCE(pg_get_userbyid(NULLIF(e.grantee, 0)), 'PUBLIC') AS a_quien,
       pg_get_userbyid(e.grantor) AS concedio, e.privilege_type
  FROM pg_attribute a, aclexplode(a.attacl) e
 WHERE a.attrelid = 'public.organization'::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY 2, 3, 5;
SELECT 'D12 disparadores de organization' AS que,
       count(*) FILTER (WHERE t.tgname NOT IN ('organization_tipo_no_cambia_con_historia',
                                               'organization_tipo_no_cambia_si_observa',
                                               'organization_la_escribe_su_duena_o_la_plataforma')) AS desconocidos,
       string_agg(t.tgname || ':' || t.tgenabled::text, ', ' ORDER BY t.tgname) AS cuales
  FROM pg_trigger t WHERE t.tgrelid = 'public.organization'::regclass AND NOT t.tgisinternal;
SELECT 'D12 nombres que crea la 0113' AS que,
       (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
          AND proname = 'vt_organization_la_escribe_su_duena_o_la_plataforma')
     + (SELECT count(*) FROM pg_trigger WHERE tgname = 'organization_la_escribe_su_duena_o_la_plataforma') AS ocupados;
WITH RECURSIVE miembros(oid) AS (
  SELECT oid FROM pg_roles WHERE rolname = 'vt_app_runtime'
  UNION
  SELECT am.member FROM pg_auth_members am JOIN miembros m ON am.roleid = m.oid
)
SELECT 'D12 actúan como vt_app_runtime' AS que, r.rolname, r.rolsuper, r.rolbypassrls,
       (r.rolsuper OR r.rolbypassrls
        OR pg_has_role(r.oid, (SELECT relowner FROM pg_class WHERE oid = 'public.organization'::regclass), 'MEMBER'))
         AS puerta_del_propietario
  FROM miembros m JOIN pg_roles r ON r.oid = m.oid ORDER BY r.rolname;
-- 0116 (D13, #331, I-10/I-34): lo que la 0116 exige antes de crear la función.
SELECT 'D13 la regla de la 0112' AS que,
       COALESCE(bool_and(NOT p.prosecdef AND p.provolatile = 's' AND md5(p.prosrc) = 'f7f50b40011504f425cda5f4540b063c'), false) AS el_medido
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_empresas_que_observa()');
SELECT 'D13 nombre que crea la 0116' AS que,
       (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'vt_procesos_que_observa') AS ocupados;
SELECT 'D13 políticas por las que cuenta' AS que, p.polname,
       (p.polcmd IN ('*', 'r') AND p.polpermissive AND p.polroles = '{0}'::oid[]
        AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())') AS el_medido
  FROM pg_policy p
 WHERE (p.polrelid = 'public.challenge'::regclass AND p.polname = 'challenge_tenant_isolation')
    OR (p.polrelid = 'public.collaboration_invitation'::regclass AND p.polname = 'collaboration_invitation_la_lee_su_duena')
 ORDER BY 2;
-- D13: propietario y RLS. Las cuatro primeras habilitadas y forzadas; `organization` sin RLS.
-- Si alguna no es de vt_migrator, la 0116 va a mano como superusuario (§4.2).
SELECT 'D13 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('challenge'), ('match_candidate'), ('collaboration_invitation'), ('regional_observation'), ('organization')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
SELECT 'D13 relaciones de observación vigentes (informativo)' AS que, count(*) AS vigentes
  FROM regional_observation WHERE revoked_at IS NULL;
SELECT 'D13 desafíos publicados o cerrados con invitación (informativo)' AS que, count(DISTINCT c.id) AS desafios
  FROM challenge c JOIN collaboration_invitation i ON i.challenge_id = c.id AND i.organization_id = c.organization_id
 WHERE c.status IN ('published', 'closed') AND c.sent_to_matching_at IS NOT NULL;
-- 0115 (D14, #391, I-32): la comuna y la cobertura las escribe la plataforma.
SELECT 'D14 la función del disparador de organization' AS que,
       COALESCE(bool_and(NOT p.prosecdef
                AND p.proconfig = '{"search_path=pg_catalog, public, pg_temp"}'::text[]
                AND md5(p.prosrc) IN ('74d7e3c0d6ce8bcb06818cf6044f4845', 'ffa1ba7988f0bf2af93b85c71407d1cb')), false) AS el_medido,
       max(CASE md5(p.prosrc) WHEN '74d7e3c0d6ce8bcb06818cf6044f4845' THEN '0113'
                              WHEN 'ffa1ba7988f0bf2af93b85c71407d1cb' THEN '0115' ELSE 'otra' END) AS cual
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_organization_la_escribe_su_duena_o_la_plataforma()');
SELECT 'D14 disparadores de organization' AS que,
       count(*) FILTER (WHERE t.tgname NOT IN ('organization_tipo_no_cambia_con_historia',
                                               'organization_tipo_no_cambia_si_observa',
                                               'organization_la_escribe_su_duena_o_la_plataforma')) AS desconocidos,
       string_agg(t.tgname || ':' || t.tgenabled::text, ', ' ORDER BY t.tgname) AS cuales
  FROM pg_trigger t WHERE t.tgrelid = 'public.organization'::regclass AND NOT t.tgisinternal;
SELECT 'D14 políticas de organization_cobertura' AS que,
       count(*) FILTER (WHERE p.polname NOT IN ('cobertura_la_lee_cualquiera',
                                                'cobertura_solo_la_propia_se_escribe', 'cobertura_solo_la_propia_se_retira',
                                                'cobertura_la_declara_la_plataforma', 'cobertura_la_retira_la_plataforma')) AS desconocidas,
       string_agg(p.polname || ':' || p.polcmd::text, ', ' ORDER BY p.polname) AS cuales
  FROM pg_policy p WHERE p.polrelid = 'public.organization_cobertura'::regclass;
SELECT 'D14 concesiones de organization_cobertura' AS que, COALESCE(pg_get_userbyid(NULLIF(e.grantee, 0)), 'PUBLIC') AS a_quien,
       pg_get_userbyid(e.grantor) AS concedio, e.privilege_type, e.is_grantable
  FROM pg_class c, aclexplode(c.relacl) e
 WHERE c.oid = 'public.organization_cobertura'::regclass
   AND pg_get_userbyid(e.grantee) IS DISTINCT FROM pg_get_userbyid(c.relowner)
 ORDER BY 2, 4;
-- D14: propietario y RLS. `organization` sin RLS; `organization_cobertura` habilitada y forzada.
-- Si alguna no es de vt_migrator, la 0115 va a mano como superusuario (§4.2).
SELECT 'D14 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('organization'), ('organization_cobertura')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
SELECT 'D14 comuna y cobertura declaradas (informativo)' AS que,
       (SELECT count(*) FROM organization WHERE comuna_cut IS NOT NULL) AS organizaciones_con_comuna,
       (SELECT count(DISTINCT organization_id) FROM organization_cobertura) AS organizaciones_con_cobertura,
       (SELECT count(*) FROM organization_cobertura) AS filas_de_cobertura;
SELECT 'D14 eventos de ficha y cobertura por quien no administra (informativo)' AS que, a.event_type, count(*) AS eventos
  FROM audit_event a
 WHERE a.event_type IN ('OrganizationUpdated', 'OrganizationCoverageSet')
   AND NOT EXISTS (SELECT 1 FROM platform_admin pa WHERE pa.vt_identity_id = a.actor_identity)
 GROUP BY 2 ORDER BY 2;
-- 0117 (D15, #332 pieza C, I-11 y propuesta I-35): lo que la 0117 exige antes de crear la función.
SELECT 'D15 la regla de la 0112' AS que,
       COALESCE(bool_and(NOT p.prosecdef AND p.provolatile = 's' AND md5(p.prosrc) = 'f7f50b40011504f425cda5f4540b063c'), false) AS el_medido
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_empresas_que_observa()');
SELECT 'D15 nombre que crea la 0117' AS que,
       (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'vt_indicadores_del_territorio') AS ocupados;
SELECT 'D15 políticas por las que cuenta' AS que, p.polname,
       (p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
        AND pg_get_expr(p.polqual, p.polrelid) = '(organization_id = vt_current_org())'
        AND pg_get_expr(p.polwithcheck, p.polrelid) = '(organization_id = vt_current_org())') AS el_medido
  FROM pg_policy p
 WHERE (p.polrelid = 'public.need'::regclass AND p.polname = 'need_tenant_isolation')
    OR (p.polrelid = 'public.challenge'::regclass AND p.polname = 'challenge_tenant_isolation')
 ORDER BY 2;
SELECT 'D15 lo que exige de la 0069 y la 0075' AS que,
       EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.need'::regclass AND a.attname = 'commune_cut'
                AND NOT a.attisdropped AND a.atttypid = 'text'::regtype) AS commune_cut,
       COALESCE((SELECT NOT p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_alcance_de_plataforma()')), false) AS alcance_de_plataforma;
-- D15: propietario y RLS. Las tres primeras habilitadas y forzadas; las otras tres sin RLS.
-- Si alguna no es de vt_migrator, la 0117 va a mano como superusuario (§4.2).
SELECT 'D15 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('need'), ('challenge'), ('regional_observation'), ('organization'), ('comuna'), ('region')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
SELECT 'D15 relaciones vigentes y su región en el catálogo (informativo)' AS que, ro.region,
       (SELECT r.codigo FROM region r WHERE lower(btrim(ro.region)) IN (lower(r.nombre), lower(r.nombre_corto))) AS region_codigo
  FROM regional_observation ro WHERE ro.revoked_at IS NULL ORDER BY 2;
SELECT 'D15 necesidades de empresas de los últimos 12 meses (informativo)' AS que,
       count(*) FILTER (WHERE n.commune_cut IS NOT NULL) AS con_comuna,
       count(*) FILTER (WHERE n.commune_cut IS NULL) AS sin_ubicar
  FROM need n JOIN organization o ON o.id = n.organization_id
 WHERE o.kind = 'empresa' AND n.created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') - interval '11 months';

-- 0114 (D16, #314 g4c, I-31): lo que la 0114 exige y lo que el acta pide contar.
SELECT 'D16 dueño' AS que, t.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM (VALUES ('indicator_definition'), ('auth_event')) AS t(relname)
  LEFT JOIN pg_class c ON c.relname = t.relname AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
 ORDER BY 2;
SELECT 'D16 política de lectura de la 0079' AS que,
       EXISTS (SELECT 1 FROM pg_policy p
                WHERE p.polrelid = 'public.indicator_definition'::regclass
                  AND p.polname = 'indicator_definition_la_lee_cualquiera'
                  AND p.polcmd = 'r' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                  AND pg_get_expr(p.polqual, p.polrelid) = 'true') AS el_medido;
SELECT 'D16 columnas de indicator_definition' AS que,
       string_agg(attname, ',' ORDER BY attnum)
         = 'id,code,name,description,formula_numerator,formula_denominator,exclusions,window_label,freshness_hours,unit,scope_level,source_ref,status,signed_by,signed_at,created_at,updated_at' AS el_medido
  FROM pg_attribute WHERE attrelid = 'public.indicator_definition'::regclass AND attnum > 0 AND NOT attisdropped;
SELECT 'D16 disparadores de indicator_definition' AS que, count(*) AS de_usuario,
       string_agg(t.tgname || ':' || t.tgenabled::text, ', ' ORDER BY t.tgname) AS cuales
  FROM pg_trigger t WHERE t.tgrelid = 'public.indicator_definition'::regclass AND NOT t.tgisinternal;
SELECT 'D16 el disparador de la 0032' AS que,
       md5(p.prosrc) = 'b24590ad986b56a50562e6275aa60660' AS el_medido,
       md5(p.prosrc) = '5125f7a57e33faae16d537e43b1c6b93' AS ya_0114
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.indicator_definition_firmada_es_inmutable()');
SELECT 'D16 CHECK de auth_event de la 0076' AS que,
       pg_get_constraintdef(k.oid) = 'CHECK ((event_type = ANY (ARRAY[''LoginStarted''::text, ''LoginSucceeded''::text, ''LoginFailed''::text, ''IdentityLinked''::text, ''LinkRequested''::text, ''ContextSwitched''::text, ''SessionRevoked''::text, ''PlatformGrantNotApplied''::text, ''PlatformAdminGranted''::text])))' AS el_medido,
       pg_get_constraintdef(k.oid) LIKE '%''IndicatorDefinitionSigned''::text%' AS ya_0114
  FROM pg_constraint k WHERE k.conrelid = 'public.auth_event'::regclass AND k.conname = 'auth_event_event_type_check';
SELECT 'D16 firmadas sin alguna de las cuatro piezas (informativo)' AS que, count(*) AS definiciones,
       string_agg(code, ', ' ORDER BY code) AS codigos
  FROM indicator_definition
 WHERE status = 'firmada'
   AND (NULLIF(btrim(formula_denominator), '') IS NULL OR NULLIF(btrim(exclusions), '') IS NULL
        OR freshness_hours IS NULL OR NULLIF(btrim(source_ref), '') IS NULL);
SELECT 'D16 definiciones por estado (informativo)' AS que, status,
       count(*) AS definiciones, count(*) FILTER (WHERE signed_by IS NOT NULL) AS con_firma
  FROM indicator_definition GROUP BY status ORDER BY status;
SELECT 'D16 filas de auth_event (para estimar la ventana)' AS que, count(*) AS filas,
       pg_size_pretty(pg_total_relation_size('public.auth_event')) AS tamano
  FROM auth_event;

-- 0118 (D17, #314 g2, D-20.1): lo que la 0118 exige antes de aplicar.
SELECT 'D17 dueño' AS que, c.relname, pg_get_userbyid(c.relowner) AS propietario,
       c.relrowsecurity AS habilitada, c.relforcerowsecurity AS forzada
  FROM pg_class c WHERE c.oid = to_regclass('public.internship_application');
SELECT 'D17 política internship_application_partes' AS que,
       COALESCE(bool_and(p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'::oid[]
                AND pg_get_expr(p.polqual, p.polrelid) = e.esperado
                AND pg_get_expr(p.polwithcheck, p.polrelid) = e.esperado), false) AS el_medido,
       (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.internship_application'::regclass) AS politicas
  FROM (VALUES ('((applicant_organization_id = vt_current_org()) OR (EXISTS ( SELECT 1
   FROM internship_opportunity o
  WHERE ((o.id = internship_application.opportunity_id) AND (o.organization_id = vt_current_org())))))')) AS e(esperado)
  LEFT JOIN pg_policy p ON p.polrelid = 'public.internship_application'::regclass
                       AND p.polname = 'internship_application_partes';
SELECT 'D17 columnas de internship_application' AS que,
       string_agg(attname, ',' ORDER BY attnum)
         = 'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at' AS el_medido,
       string_agg(attname, ',' ORDER BY attnum)
         = 'id,opportunity_id,applicant_person_id,applicant_organization_id,registered_by,motivation,status,selected_by,selected_at,assignable,rejected_reason,created_at,updated_at,applicant_label' AS ya_0118
  FROM pg_attribute WHERE attrelid = 'public.internship_application'::regclass AND attnum > 0 AND NOT attisdropped;
SELECT 'D17 disparadores de internship_application' AS que, count(*) AS de_usuario,
       string_agg(t.tgname || ':' || t.tgenabled::text, ', ' ORDER BY t.tgname) AS cuales
  FROM pg_trigger t WHERE t.tgrelid = 'public.internship_application'::regclass AND NOT t.tgisinternal;
SELECT 'D17 el disparador de la 0111' AS que,
       md5(p.prosrc) = 'c54374474dd4822ba0365e3ccfdc9474' AS el_medido,
       md5(p.prosrc) = 'f6adfce44cf93a35f3d892c7095891e3' AS ya_0118
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.vt_internship_application_cada_parte()');
SELECT 'D17 UNIQUE internship_application_unica de la 0019' AS que,
       COALESCE(bool_and(pg_get_constraintdef(k.oid) = 'UNIQUE (opportunity_id, applicant_person_id)'), false) AS el_medido
  FROM pg_constraint k WHERE k.conrelid = 'public.internship_application'::regclass AND k.conname = 'internship_application_unica';
SELECT 'D17 nombres que crea la 0118' AS que, count(*) AS ocupados
  FROM (SELECT conname AS nombre FROM pg_constraint WHERE conrelid = 'public.internship_application'::regclass
        UNION ALL SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace) n
 WHERE n.nombre IN ('internship_application_nombre_dicho', 'internship_application_postulante_dicha',
                    'internship_application_nombre_unico');
SELECT 'D17 postulaciones por estado (informativo)' AS que, status, count(*) AS filas,
       count(*) FILTER (WHERE applicant_person_id IS NULL) AS sin_persona
  FROM internship_application GROUP BY status ORDER BY status;
ROLLBACK;
