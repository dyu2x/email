import pg from "pg";
const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      email text PRIMARY KEY,
      display_name text NOT NULL DEFAULT '',
      role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin','superadmin')),
      theme text NOT NULL DEFAULT 'light',
      signature text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id bigserial PRIMARY KEY,
      actor text NOT NULL,
      action text NOT NULL,
      target text NOT NULL DEFAULT '',
      details jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key text PRIMARY KEY,
      value text NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mail_templates (
      id bigserial PRIMARY KEY,
      email text NOT NULL,
      name text NOT NULL,
      subject text NOT NULL DEFAULT '',
      body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(email,name)
    );
  `);
  const admin = (process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  if (admin) {
    await pool.query(
      `INSERT INTO user_profiles(email,display_name,role) VALUES($1,'Administrator','superadmin')
       ON CONFLICT(email) DO UPDATE SET role='superadmin', updated_at=now()`,
      [admin]
    );
  }
}
export async function audit(actor, action, target="", details={}) {
  await pool.query("INSERT INTO audit_logs(actor,action,target,details) VALUES($1,$2,$3,$4)",[actor,action,target,details]);
}
