import pg from 'pg';
import { CATALOG } from './networks/catalog.js';

const { Pool } = pg;
// Numeric/bigint come back as strings by default; parse them for convenience.
pg.types.setTypeParser(1700, v => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(20, v => (v === null ? null : parseInt(v, 10)));

let pool;
export function db() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 8,
      ssl: /sslmode=require|railway\.app|rlwy\.net/.test(process.env.DATABASE_URL) && !/railway\.internal/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}
export const q = (text, params) => db().query(text, params);
export const one = async (text, params) => (await q(text, params)).rows[0] || null;
export const many = async (text, params) => (await q(text, params)).rows;
export async function closeDb() { if (pool) { await pool.end(); pool = null; } }

const MIGRATIONS = [
  // 1 — core schema
  `
  CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz DEFAULT now());

  CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL, created_at timestamptz DEFAULT now(), last_login timestamptz);

  -- Encrypted secrets (AES-256-GCM). Values never leave the server in plaintext via the API.
  CREATE TABLE IF NOT EXISTS secrets (name text PRIMARY KEY, ciphertext text NOT NULL, updated_at timestamptz DEFAULT now(), meta jsonb DEFAULT '{}');

  CREATE TABLE IF NOT EXISTS affiliate_networks (
    id text PRIMARY KEY, name text NOT NULL, kind text NOT NULL,
    status text NOT NULL DEFAULT 'not_applied', -- not_applied | applied | pending_approval | approved | rejected | suspended
    publisher_id text, tracking_tag text, notes text, research jsonb DEFAULT '{}',
    api_status text DEFAULT 'not_configured', last_checked timestamptz, updated_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS products (
    id serial PRIMARY KEY, slug text UNIQUE NOT NULL,
    name text NOT NULL, name_he text, description text, description_he text,
    merchant text, merchant_domain text, original_url text, price numeric, currency text DEFAULT 'USD',
    commission_rate numeric, commission_amount numeric, commission_conditions text,
    network_id text REFERENCES affiliate_networks(id), category text,
    images jsonb DEFAULT '[]', image_rights text DEFAULT 'none', -- none | merchant_feed | own_photo | licensed | generated
    specs jsonb DEFAULT '{}', claims jsonb DEFAULT '[]', -- verified claims with sources
    countries jsonb DEFAULT '[]', marketing_restrictions text,
    status text NOT NULL DEFAULT 'candidate', -- candidate | qualified | approved | promoting | paused | rejected | unavailable
    viral_score numeric, score_confidence numeric, score_breakdown jsonb DEFAULT '{}',
    source text, availability text DEFAULT 'unknown', last_availability_check timestamptz,
    created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS trend_signals (
    id serial PRIMARY KEY, product_id int REFERENCES products(id) ON DELETE CASCADE, term text,
    source text NOT NULL, metric text NOT NULL, value numeric, baseline numeric, growth numeric,
    url text, evidence jsonb DEFAULT '{}', observed_at timestamptz DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS trend_signals_product ON trend_signals(product_id, observed_at DESC);

  CREATE TABLE IF NOT EXISTS affiliate_links (
    id serial PRIMARY KEY, product_id int REFERENCES products(id) ON DELETE CASCADE,
    network_id text REFERENCES affiliate_networks(id), slug text UNIQUE NOT NULL,
    affiliate_url text NOT NULL, source text NOT NULL DEFAULT 'manual', -- manual | network_api | sitestripe
    status text NOT NULL DEFAULT 'unverified', -- unverified | verified | invalid | expired
    last_check jsonb, last_checked timestamptz, created_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS clicks (
    id bigserial PRIMARY KEY, link_id int REFERENCES affiliate_links(id) ON DELETE SET NULL,
    post_id int, platform text, campaign_id int, ip_hash text, ua text, referrer text, country text,
    is_bot boolean DEFAULT false, created_at timestamptz DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS clicks_link ON clicks(link_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS campaigns (
    id serial PRIMARY KEY, product_id int REFERENCES products(id) ON DELETE CASCADE, name text,
    status text NOT NULL DEFAULT 'draft', -- draft | awaiting_approval | approved | running | paused | stopped | completed
    platforms jsonb DEFAULT '["tiktok","instagram","youtube"]', max_posts_per_day int DEFAULT 1,
    notes text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS creatives (
    id serial PRIMARY KEY, product_id int REFERENCES products(id) ON DELETE CASCADE, campaign_id int REFERENCES campaigns(id) ON DELETE SET NULL,
    kind text NOT NULL, -- video | image | script
    style text, concept text, platform text, lang text DEFAULT 'he',
    hook text, script jsonb, caption text, hashtags jsonb DEFAULT '[]', disclosure text,
    file_path text, thumb_path text, width int, height int, duration_sec numeric,
    ai_generated boolean DEFAULT true, providers jsonb DEFAULT '{}',
    qa_status text DEFAULT 'pending', qa_report jsonb, approved_by_user boolean DEFAULT false,
    created_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS social_accounts (
    platform text PRIMARY KEY, handle text, display_name text, external_id text,
    status text NOT NULL DEFAULT 'not_connected', -- not_connected | connected | token_expired | error | app_review_required
    scopes jsonb DEFAULT '[]', token_expires_at timestamptz, publish_mode text DEFAULT 'manual', -- api_public | api_private_only | manual
    last_error text, last_checked timestamptz, meta jsonb DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS posts (
    id serial PRIMARY KEY, creative_id int REFERENCES creatives(id) ON DELETE SET NULL, campaign_id int REFERENCES campaigns(id) ON DELETE SET NULL,
    product_id int REFERENCES products(id) ON DELETE SET NULL, platform text NOT NULL, link_id int REFERENCES affiliate_links(id),
    status text NOT NULL DEFAULT 'scheduled', -- scheduled | needs_confirmation | publishing | published | published_private | failed | cancelled | manual_pending
    scheduled_at timestamptz, published_at timestamptz, external_id text, external_url text,
    visibility_verified boolean DEFAULT false, attempts int DEFAULT 0, last_error text, caption text,
    metrics jsonb DEFAULT '{}', metrics_updated_at timestamptz, created_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS commissions (
    id serial PRIMARY KEY, network_id text REFERENCES affiliate_networks(id), external_id text,
    product_id int REFERENCES products(id) ON DELETE SET NULL, link_id int, order_date timestamptz,
    sale_amount numeric, commission numeric NOT NULL, currency text DEFAULT 'USD',
    status text NOT NULL, -- pending | approved | rejected | paid
    source text NOT NULL, -- network_api | csv_import (never 'estimate')
    raw jsonb, imported_at timestamptz DEFAULT now(), UNIQUE (network_id, external_id)
  );

  CREATE TABLE IF NOT EXISTS payouts (
    id serial PRIMARY KEY, network_id text REFERENCES affiliate_networks(id), external_id text, amount numeric NOT NULL,
    currency text DEFAULT 'USD', status text NOT NULL, paid_at timestamptz, source text NOT NULL, raw jsonb,
    UNIQUE (network_id, external_id)
  );

  CREATE TABLE IF NOT EXISTS automation_rules (
    id serial PRIMARY KEY, name text NOT NULL, enabled boolean DEFAULT true, rule jsonb NOT NULL, created_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id serial PRIMARY KEY, kind text NOT NULL, payload jsonb DEFAULT '{}', status text NOT NULL DEFAULT 'queued', -- queued | running | done | failed | cancelled
    run_at timestamptz DEFAULT now(), attempts int DEFAULT 0, max_attempts int DEFAULT 3, last_error text, result jsonb,
    created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS jobs_due ON jobs(status, run_at);

  -- Shared activity / audit log for all agents and users.
  CREATE TABLE IF NOT EXISTS activity_log (
    id bigserial PRIMARY KEY, agent text NOT NULL, action text NOT NULL, level text DEFAULT 'info', -- info | warn | error | audit
    message text, data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS activity_log_time ON activity_log(created_at DESC);

  CREATE TABLE IF NOT EXISTS notifications (
    id serial PRIMARY KEY, level text DEFAULT 'info', title text NOT NULL, body text, read boolean DEFAULT false, created_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS integration_checks (
    id serial PRIMARY KEY, integration text NOT NULL, status text NOT NULL, -- verified | connected_untested | awaiting_approval | requires_action | unavailable
    detail text, evidence jsonb DEFAULT '{}', checked_at timestamptz DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS integration_checks_i ON integration_checks(integration, checked_at DESC);

  CREATE TABLE IF NOT EXISTS sessions (id text PRIMARY KEY, user_id int REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, created_at timestamptz DEFAULT now());
  CREATE TABLE IF NOT EXISTS oauth_states (state text PRIMARY KEY, platform text NOT NULL, verifier text, created_at timestamptz DEFAULT now());
  `,
  // 2 — network activation evidence
  `ALTER TABLE affiliate_networks ADD COLUMN IF NOT EXISTS activated_at timestamptz;
   ALTER TABLE affiliate_networks ADD COLUMN IF NOT EXISTS evidence text;
   ALTER TABLE affiliate_networks ADD COLUMN IF NOT EXISTS applied_at timestamptz;`,
  // 3 — multi-network product data + opportunity engine
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS opportunity_score numeric;
   ALTER TABLE products ADD COLUMN IF NOT EXISTS opportunity jsonb DEFAULT '{}';
   ALTER TABLE products ADD COLUMN IF NOT EXISTS merchant_data jsonb DEFAULT '{}';
   ALTER TABLE products ADD COLUMN IF NOT EXISTS external_id text;
   CREATE INDEX IF NOT EXISTS products_ext ON products(network_id, external_id);
   ALTER TABLE affiliate_links ADD COLUMN IF NOT EXISTS program_ref text;`,
];

export async function migrate() {
  await q('CREATE TABLE IF NOT EXISTS schema_migrations (version int PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  const done = new Set((await many('SELECT version FROM schema_migrations')).map(r => r.version));
  for (let i = 0; i < MIGRATIONS.length; i++) {
    const v = i + 1;
    if (done.has(v)) continue;
    const client = await db().connect();
    try {
      await client.query('BEGIN');
      await client.query(MIGRATIONS[i]);
      await client.query('INSERT INTO schema_migrations(version) VALUES ($1)', [v]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  await seed();
}

// Seed the affiliate network registry with researched facts. Status always starts as not_applied:
// nothing is claimed as connected until approval is verified by the user / API.
async function seed() {
  for (const n of CATALOG) {
    await q('INSERT INTO affiliate_networks(id,name,kind) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, kind=EXCLUDED.kind', [n.id, n.name, n.kind]);
  }
  for (const p of ['tiktok', 'instagram', 'youtube']) {
    await q('INSERT INTO social_accounts(platform, handle) VALUES ($1,$2) ON CONFLICT (platform) DO NOTHING', [p, 'kuriofind']);
  }
  const defaults = {
    emergency_stop: false,
    limits: { max_posts_per_day_per_platform: 2, min_hours_between_posts: 4, max_new_campaigns_per_day: 3, max_creatives_per_product: 6 },
    require_user_approval_before_publish: true,
    language: 'he',
    discovery: { min_score_to_qualify: 55, watch_terms: [] },
  };
  for (const [k, v] of Object.entries(defaults)) {
    await q('INSERT INTO settings(key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [k, JSON.stringify(v)]);
  }
  const rules = [
    ['עצירת קידום למוצרים ללא קליקים', { when: 'product_clicks_14d_lt', value: 5, min_posts: 4, then: 'pause_product' }],
    ['עצירה אם קישור אפיליאייט נכשל בבדיקה', { when: 'link_invalid', then: 'pause_product_and_cancel_posts' }],
    ['הגבלת פרסומים יומית', { when: 'daily_post_cap', then: 'defer' }],
  ];
  const have = await one('SELECT count(*)::int n FROM automation_rules');
  if (!have.n) for (const [n, r] of rules) await q('INSERT INTO automation_rules(name, rule) VALUES ($1,$2)', [n, JSON.stringify(r)]);
}

export async function getSetting(key, fallback = null) {
  const r = await one('SELECT value FROM settings WHERE key=$1', [key]);
  return r ? r.value : fallback;
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()', [key, JSON.stringify(value)]);
}
