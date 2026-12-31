import bcrypt from 'bcrypt';
import crypto from 'crypto';
import passport from 'passport';
import session from 'express-session';
import createSQLiteSessionStore from 'connect-sqlite3';
import { Strategy as LocalStrategy } from 'passport-local';
import ChatServer from './index';
import { config } from './config';

const secret = config.authSecret;

export function configurePassport(context: ChatServer) {
    const SQLiteStore = createSQLiteSessionStore(session);
    // Keep session data on the same persistent volume as the application's SQLite data.
    const sessionStore = new SQLiteStore({ db: 'sessions.db', dir: './data' });

    passport.use(new LocalStrategy(async (email: string, password: string, cb: any) => {
        const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        const user = await context.database.getUser(normalizedEmail);

        if (!user) {
            return cb(null, false, { message: 'Incorrect username or password.' });
        }

        try {
            const isPasswordCorrect = user.salt
                ? crypto.timingSafeEqual(user.passwordHash, crypto.pbkdf2Sync(password, user.salt, 310000, 32, 'sha256'))
                : await bcrypt.compare(password, user.passwordHash.toString());

            if (!isPasswordCorrect) {
                return cb(null, false, { message: 'Incorrect username or password.' });
            }

            return cb(null, user);
        } catch (e) {
            cb(e);
        }
    }));

    passport.serializeUser((user: any, cb: any) => {
        process.nextTick(() => {
            cb(null, { id: user.id, username: user.username });
        });
    });

    passport.deserializeUser((user: any, cb: any) => {
        process.nextTick(() => {
            return cb(null, user);
        });
    });

    // Railway terminates HTTPS at its edge; trust the proxy so secure cookies work.
    if (process.env.NODE_ENV === 'production') {
        context.app.set('trust proxy', 1);
    }

    context.app.use(session({
        secret,
        resave: false,
        saveUninitialized: false,
        store: sessionStore as any,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
        },
    }));
    context.app.use(passport.authenticate('session'));

    context.app.post('/chatapi/login', passport.authenticate('local', {
        successRedirect: '/',
        failureRedirect: '/?error=login'
    }));

    context.app.post('/chatapi/register', async (req, res, next) => {
        const username = typeof req.body?.username === 'string'
            ? req.body.username.trim().toLowerCase()
            : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const passwordBytes = Buffer.byteLength(password, 'utf8');

        // bcrypt only uses the first 72 bytes; reject longer values rather than
        // silently treating distinct passwords as equivalent.
        if (!username || !password || passwordBytes < 12 || passwordBytes > 72) {
            res.redirect('/?error=register');
            return;
        }

        try {
            const hashedPassword = await bcrypt.hash(password, 12);
            await context.database.createUser(username, Buffer.from(hashedPassword));

            passport.authenticate('local')(req, res, () => {
                res.redirect('/');
            });
        } catch (err) {
            // Do not expose database details or credentials in the response.
            console.error('ChatBee registration failed:', err instanceof Error ? err.message : 'unknown error');
            res.redirect('/?error=register');
        }
    });

    context.app.all('/chatapi/logout', (req, res, next) => {
        req.logout((err) => {
            if (err) {
                return next(err);
            }
            res.redirect('/');
        });
    });
}