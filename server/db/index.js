const path = require('node:path');
const dotenv = require('dotenv');
const { Pool } = require('pg');

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL must be set to connect to PostgreSQL');
}

const { hostname } = new URL(connectionString);
const usesHostedPostgres = hostname.endsWith('.neon.tech')
  || hostname.endsWith('.supabase.co')
  || hostname.endsWith('.supabase.com');

const poolOptions = { connectionString };

if (usesHostedPostgres) {
  poolOptions.ssl = { rejectUnauthorized: true };
}

const pool = new Pool(poolOptions);

module.exports = pool;
