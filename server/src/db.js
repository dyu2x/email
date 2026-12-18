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
    CREATE TABLE IF NOT EXISTS departments (
      id bigserial PRIMARY KEY,
      name text NOT NULL UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS department_id bigint REFERENCES departments(id) ON DELETE SET NULL;
    ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
    ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_role_check CHECK (role IN ('user','manager','admin','superadmin'));
    CREATE TABLE IF NOT EXISTS shared_contacts (
      id bigserial PRIMARY KEY,
      display_name text NOT NULL,
      email text NOT NULL,
      company text NOT NULL DEFAULT '',
      phone text NOT NULL DEFAULT '',
      department_id bigint REFERENCES departments(id) ON DELETE SET NULL,
      notes text NOT NULL DEFAULT '',
      created_by text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(email)
    );
    CREATE INDEX IF NOT EXISTS shared_contacts_name_idx ON shared_contacts(lower(display_name));
    CREATE TABLE IF NOT EXISTS mailbox_rules (
      id bigserial PRIMARY KEY,
      email text NOT NULL,
      name text NOT NULL,
      match_field text NOT NULL CHECK(match_field IN ('from','subject','to')),
      match_value text NOT NULL,
      action text NOT NULL CHECK(action IN ('mark_read','star','move')),
      action_value text NOT NULL DEFAULT '',
      enabled boolean NOT NULL DEFAULT true,
      priority integer NOT NULL DEFAULT 100,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS mailbox_rules_email_idx ON mailbox_rules(email,enabled,priority);
    CREATE TABLE IF NOT EXISTS mailbox_rule_state (
      email text PRIMARY KEY,
      uidvalidity text NOT NULL,
      last_uid bigint NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS scheduled_emails (
      id bigserial PRIMARY KEY,
      email text NOT NULL,
      password_enc text NOT NULL,
      recipients text NOT NULL,
      cc text NOT NULL DEFAULT '',
      bcc text NOT NULL DEFAULT '',
      subject text NOT NULL,
      text_body text NOT NULL DEFAULT '',
      html_body text NOT NULL DEFAULT '',
      attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
      send_at timestamptz NOT NULL,
      status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','sent','failed','cancelled')),
      last_error text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now(),
      sent_at timestamptz
    );
    ALTER TABLE scheduled_emails ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
    CREATE INDEX IF NOT EXISTS scheduled_emails_due_idx ON scheduled_emails(status,send_at);
    -- Mailbox credentials are AES-256-GCM encrypted with CREDENTIAL_ENCRYPTION_KEY.
    -- They are retained only to run the requested 25-day Trash retention worker.
    CREATE TABLE IF NOT EXISTS mailbox_credentials (
      email text PRIMARY KEY,
      password_enc text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS mail_trash_items (
      id bigserial PRIMARY KEY,
      email text NOT NULL,
      trash_uidvalidity text NOT NULL,
      trash_uid bigint NOT NULL,
      message_id text NOT NULL DEFAULT '',
      subject text NOT NULL DEFAULT '',
      original_folder text NOT NULL DEFAULT 'INBOX',
      internal_date timestamptz,
      trashed_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(email,trash_uidvalidity,trash_uid)
    );
    CREATE INDEX IF NOT EXISTS mail_trash_expiry_idx ON mail_trash_items(trashed_at);
    CREATE INDEX IF NOT EXISTS mail_trash_mailbox_idx ON mail_trash_items(email);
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
