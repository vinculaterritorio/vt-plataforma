import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  host: '127.0.0.1',
  port: 55432,
  user: 'vt_migrator',
  password: 'vt_password_dev',
  database: 'vt_dev',
});

const MARIA_VT_IDENTITY = "00000000-0000-4000-8000-000000000031";
const MEMBERSHIP_MARIA_ST_NUBLE = "00000000-0000-4000-8000-000000000012";
const ORG_ST_NUBLE = "00000000-0000-4000-8000-000000000002";
const SID_MARIA_S003B = "beefbeef-0005-4000-8000-000000000005";

try {
  console.log("=== Sesión en BD ===");
  const sesion = await pool.query(
    `SELECT sid, vt_identity_id, organization_id, membership_id, expires_at FROM session WHERE sid = $1::uuid`,
    [SID_MARIA_S003B]
  );
  console.log(JSON.stringify(sesion.rows[0], null, 2));

  console.log("\n=== Membresía en BD ===");
  const member = await pool.query(
    `SELECT id, vt_identity_id, organization_id, role, status FROM membership WHERE id = $1::uuid`,
    [MEMBERSHIP_MARIA_ST_NUBLE]
  );
  console.log(JSON.stringify(member.rows[0], null, 2));

  console.log("\n=== setContext UPDATE query — test all conditions ===");
  const predict = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM session WHERE sid = $1::uuid) as session_exists,
      (SELECT COUNT(*) FROM membership WHERE id = $3::uuid) as member_exists,
      (SELECT COUNT(*) FROM session s, membership m
       WHERE s.sid = $1::uuid 
         AND s.expires_at > now()
         AND m.id = $3::uuid 
         AND m.organization_id = $2::uuid 
         AND m.role = $4 
         AND m.vt_identity_id = s.vt_identity_id
         AND m.status = 'active' 
         AND m.valid_from <= now()
         AND (m.valid_until IS NULL OR m.valid_until > now())
      ) as would_match
  `, [SID_MARIA_S003B, ORG_ST_NUBLE, MEMBERSHIP_MARIA_ST_NUBLE, 'gestor_regional']);
  console.log(JSON.stringify(predict.rows[0], null, 2));

} finally {
  await pool.end();
}
