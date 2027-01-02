import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { parse } from 'yaml';
import type { Knex } from 'knex';

export interface Config {
    services?: {
        openai?: { apiKey?: string };
        elevenlabs?: { apiKey?: string };
    };
    tls?: { selfSigned?: boolean; key?: string; cert?: string };
    database: Knex.Config;
    authSecret: string;
    auth0?: { clientID?: string; issuer?: string };
    publicSiteURL?: string;
    rateLimit: { windowMs?: number; max?: number };
}

let config: Config = {
    authSecret: crypto.randomBytes(32).toString('hex'),
    database: {
        client: 'sqlite3',
        connection: { filename: './data/chat.sqlite' },
        useNullAsDefault: true,
    },
    rateLimit: { max: 100, windowMs: 60 * 1000 },
};

if (!fs.existsSync('./data')) fs.mkdirSync('./data', { recursive: true });

const filename = process.env.CHATWITHGPT_CONFIG_FILENAME
    ? path.resolve(process.env.CHATWITHGPT_CONFIG_FILENAME)
    : path.resolve(__dirname, '../data/config.yaml');

if (fs.existsSync(filename)) {
    config = { ...config, ...parse(fs.readFileSync(filename).toString()) };
    console.log('Loaded config from:', filename);
}

if (process.env.AUTH_SECRET) config.authSecret = process.env.AUTH_SECRET;

// Production uses durable PostgreSQL and R2. SQLite remains available only for
// local development and CI smoke tests; Cloudflare Container disks are ephemeral.
if (process.env.DATABASE_URL) {
    config.database = {
        client: 'pg',
        connection: {
            connectionString: process.env.DATABASE_URL,
            ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
        },
        pool: { min: 0, max: 10 },
    };
}

if (process.env.NODE_ENV === 'production') {
    const required = [
        'AUTH_SECRET',
        'DATABASE_URL',
        'S3_BUCKET',
        'S3_ENDPOINT',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
    ];
    const missing = required.filter((name) => !process.env[name]);
    if (missing.length) {
        throw new Error(`Missing required production configuration: ${missing.join(', ')}`);
    }
}

if (process.env.RATE_LIMIT_WINDOW_MS) config.rateLimit.windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10);
if (process.env.RATE_LIMIT_MAX) config.rateLimit.max = parseInt(process.env.RATE_LIMIT_MAX, 10);

if (process.argv.includes('--self-signed')) config.tls = { selfSigned: true };
if (config.publicSiteURL) config.publicSiteURL = config.publicSiteURL.replace(/\/$/, '');

export { config };
