import session from 'express-session';
import { Pool } from 'pg';

type Callback = (error?: any, value?: any) => void;

/**
 * PostgreSQL-backed express-session store.
 * The table is created idempotently and survives Container restarts/replacements.
 */
export default class PostgresSessionStore extends session.Store {
    private pool: Pool;
    private ready: Promise<void>;

    constructor(connectionString: string) {
        super();
        this.pool = new Pool({
            connectionString,
            ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
            max: 10,
        });
        this.ready = this.pool.query(`
            CREATE TABLE IF NOT EXISTS chatbee_sessions (
                sid VARCHAR NOT NULL PRIMARY KEY,
                sess JSON NOT NULL,
                expire TIMESTAMP NOT NULL
            )
        `).then(() => undefined);
    }

    get(sid: string, callback: Callback): void {
        this.ready
            .then(() => this.pool.query(
                'SELECT sess FROM chatbee_sessions WHERE sid = $1 AND expire > NOW()',
                [sid],
            ))
            .then((result) => callback(null, result.rows[0]?.sess ?? null))
            .catch((error) => callback(error));
    }

    set(sid: string, value: any, callback?: Callback): void {
        const expires = value?.cookie?.expires
            ? new Date(value.cookie.expires)
            : new Date(Date.now() + 24 * 60 * 60 * 1000);
        this.ready
            .then(() => this.pool.query(
                `INSERT INTO chatbee_sessions (sid, sess, expire)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire`,
                [sid, JSON.stringify(value), expires],
            ))
            .then(() => callback?.())
            .catch((error) => callback?.(error));
    }

    destroy(sid: string, callback?: Callback): void {
        this.ready
            .then(() => this.pool.query('DELETE FROM chatbee_sessions WHERE sid = $1', [sid]))
            .then(() => callback?.())
            .catch((error) => callback?.(error));
    }

    touch(sid: string, value: any, callback?: Callback): void {
        const expires = value?.cookie?.expires
            ? new Date(value.cookie.expires)
            : new Date(Date.now() + 24 * 60 * 60 * 1000);
        this.ready
            .then(() => this.pool.query(
                'UPDATE chatbee_sessions SET expire = $2 WHERE sid = $1',
                [sid, expires],
            ))
            .then(() => callback?.())
            .catch((error) => callback?.(error));
    }
}
