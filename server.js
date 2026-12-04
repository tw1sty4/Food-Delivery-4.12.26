import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sqlite3 from 'sqlite3';

const PORT = 3000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_FILE = path.join(__dirname, 'database.db');
const TEMPLATES_DIR = path.join(__dirname, 'templates');

function hashSecret(secret) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
    return `${salt}:${hash}`;
}

function verifySecret(secret, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, key] = storedHash.split(':');
    const keyBuffer = Buffer.from(key, 'hex');
    const derivedKey = crypto.scryptSync(secret, salt, 64);
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

const db = new sqlite3.Database(DB_FILE, (err) => {
    if (err) return console.error('Ошибка БД:', err.message);

    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        secret_word_hash TEXT NOT NULL,
        theme TEXT DEFAULT 'light'
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS restaurants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        address TEXT NOT NULL,
        rating REAL DEFAULT 4.9,
        image_url TEXT DEFAULT '/restaurant.jpg'
    )`, () => {
        db.get("SELECT COUNT(*) as count FROM restaurants", (e, row) => {
            if (!e && row && row.count === 0) {
                db.run(
                    `INSERT INTO restaurants (name, description, address, rating, image_url) VALUES (?, ?, ?, ?, ?)`,
                    ['Бургер-Пицца', 'Сочные авторские бургеры на гриле и горячая итальянская пицца на тонком тесте. Доставка за 30 минут!', 'ул. Пушкина, д. 10', 4.9, '/restaurant.jpg']
                );
            }
        });
    });

    db.run(`CREATE TABLE IF NOT EXISTS dishes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        restaurant_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        weight TEXT,
        price REAL NOT NULL,
        image_url TEXT NOT NULL
    )`, () => {
        db.get("SELECT COUNT(*) as count FROM dishes", (e, row) => {
            if (!e && row && row.count === 0) {
                db.run(`INSERT INTO dishes (restaurant_id, name, description, weight, price, image_url) VALUES 
                    (1, 'Пицца Пепперони', 'Классическая пицца с пикантной пепперони, тянущейся моцареллой и томатным соусом на тонком тесте.', '520 г · 30 см', 590, '/pizza.jpg'),
                    (1, 'Фирменный Бургер', 'Мраморная говядина прожарки medium, сыр чеддер, хрустящий бекон, маринованные огурчики и фирменный соус гриль.', '340 г', 450, '/burger.jpg')`);
            }
        });
    });

    db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        items TEXT NOT NULL,
        delivery_address TEXT NOT NULL,
        payment_method TEXT DEFAULT 'Картой онлайн',
        comment TEXT,
        total_price REAL NOT NULL,
        status TEXT DEFAULT 'Готовится',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

const getRequestBody = (req) => new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({}); } });
});

const getCookieUser = (req) => {
    const cookies = req.headers.cookie || '';
    const match = cookies.match(/username=([^;]+)/);
    if (!match) return null;
    try { return decodeURIComponent(match[1]); } catch { return null; }
};

const serveFile = (res, filePath, contentType) => {
    if (!fs.existsSync(filePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(`404: Файл не найден (${path.basename(filePath)})`);
    }
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
};
const requestHandler = async (req, res) => {
    const urlPath = req.url.split('?')[0];

    const htmlRoutes = {
        '/': 'auth.html',
        '/auth.html': 'auth.html',
        '/catalog.html': 'catalog.html',
        '/menu.html': 'menu.html',
        '/cart.html': 'cart.html',
        '/checkout.html': 'checkout.html',
        '/orders.html': 'orders.html'
    };

    if (htmlRoutes[urlPath] && req.method === 'GET') {
        return serveFile(res, path.join(TEMPLATES_DIR, htmlRoutes[urlPath]), 'text/html; charset=utf-8');
    }

    if (urlPath === '/style.css') return serveFile(res, path.join(TEMPLATES_DIR, 'style.css'), 'text/css');
    if (urlPath === '/app.js') return serveFile(res, path.join(TEMPLATES_DIR, 'app.js'), 'application/javascript; charset=utf-8');
    if (urlPath === '/pizza.jpg') return serveFile(res, path.join(TEMPLATES_DIR, 'pizza.jpg'), 'image/jpeg');
    if (urlPath === '/burger.jpg') return serveFile(res, path.join(TEMPLATES_DIR, 'burger.jpg'), 'image/jpeg');
    if (urlPath === '/restaurant.jpg') return serveFile(res, path.join(TEMPLATES_DIR, 'restaurant.jpg'), 'image/jpeg');

    if (urlPath === '/api/me' && req.method === 'GET') {
        const user = getCookieUser(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(user ? { authenticated: true, username: user } : { authenticated: false }));
    }

    if (urlPath === '/api/logout' && req.method === 'POST') {
        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Set-Cookie': 'username=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'
        });
        return res.end(JSON.stringify({ status: 'success' }));
    }

    if (urlPath === '/api/register' && req.method === 'POST') {
        const { username, password, secretWord, theme } = await getRequestBody(req);
        if (!username?.trim() || !password?.trim() || !secretWord?.trim()) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Заполните все обязательные поля!' }));
        }
        const cleanUser = username.trim();
        const lowerUser = cleanUser.toLowerCase();
        const initTheme = theme === 'dark' ? 'dark' : 'light';

        db.get("SELECT id FROM users WHERE username = ?", [lowerUser], (err, row) => {
            if (row) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ status: 'error', message: 'Этот логин уже занят!' }));
            }
            db.run(
                "INSERT INTO users (username, password_hash, secret_word_hash, theme) VALUES (?, ?, ?, ?)",
                [lowerUser, hashSecret(password), hashSecret(secretWord.trim().toLowerCase()), initTheme],
                function(insErr) {
                    if (insErr) {
                        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                        return res.end(JSON.stringify({ status: 'error', message: 'Ошибка базы данных' }));
                    }
                    res.writeHead(201, {
                        'Content-Type': 'application/json; charset=utf-8',
                        'Set-Cookie': `username=${encodeURIComponent(cleanUser)}; Path=/; HttpOnly; SameSite=Lax`
                    });
                    res.end(JSON.stringify({ status: 'success', username: cleanUser, theme: initTheme }));
                }
            );
        });
        return;
    }

    if (urlPath === '/api/login' && req.method === 'POST') {
        const { username, password } = await getRequestBody(req);
        if (!username?.trim() || !password) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Введите логин и пароль!' }));
        }
        const cleanUser = username.trim();
        db.get("SELECT password_hash, theme FROM users WHERE username = ?", [cleanUser.toLowerCase()], (err, userFound) => {
            if (userFound && verifySecret(password, userFound.password_hash)) {
                res.writeHead(200, {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Set-Cookie': `username=${encodeURIComponent(cleanUser)}; Path=/; HttpOnly; SameSite=Lax`
                });
                return res.end(JSON.stringify({ status: 'success', username: cleanUser, theme: userFound.theme }));
            }
            res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ status: 'error', message: 'Неверный логин или пароль!' }));
        });
        return;
    }

    if (urlPath === '/api/reset-password' && req.method === 'POST') {
        const { username, secretWord, newPassword } = await getRequestBody(req);
        if (!username?.trim() || !secretWord?.trim() || !newPassword?.trim()) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Заполните все поля!' }));
        }
        db.get("SELECT id, secret_word_hash FROM users WHERE username = ?", [username.trim().toLowerCase()], (err, userFound) => {
            if (!userFound) {
                res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ status: 'error', message: 'Пользователь не найден!' }));
            }
            if (!verifySecret(secretWord.trim().toLowerCase(), userFound.secret_word_hash)) {
                res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ status: 'error', message: 'Неверное кодовое слово!' }));
            }
            db.run("UPDATE users SET password_hash = ? WHERE id = ?", [hashSecret(newPassword), userFound.id], () => {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ status: 'success', message: 'Пароль успешно изменён! Теперь войдите.' }));
            });
        });
        return;
    }

    if (urlPath === '/api/get-theme' && req.method === 'GET') {
        const user = getCookieUser(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        if (!user) return res.end(JSON.stringify({ theme: null }));
        db.get("SELECT theme FROM users WHERE username = ?", [user.toLowerCase()], (err, row) => {
            res.end(JSON.stringify({ theme: row ? row.theme : null }));
        });
        return;
    }

    if (urlPath === '/api/save-theme' && req.method === 'POST') {
        const user = getCookieUser(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        if (!user) return res.end(JSON.stringify({ status: 'guest' }));
        const { theme } = await getRequestBody(req);
        db.run("UPDATE users SET theme = ? WHERE username = ?", [theme === 'dark' ? 'dark' : 'light', user.toLowerCase()], () => {
            res.end(JSON.stringify({ status: 'success' }));
        });
        return;
    }

    if (urlPath === '/api/restaurant-menu' && req.method === 'GET') {
        db.get("SELECT * FROM restaurants LIMIT 1", [], (err, restaurant) => {
            db.all("SELECT * FROM dishes WHERE restaurant_id = ?", [restaurant?.id || 1], (dErr, dishes) => {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ restaurant, dishes: dishes || [] }));
            });
        });
        return;
    }

    if (urlPath === '/api/orders' && req.method === 'GET') {
        const user = getCookieUser(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        if (!user) return res.end(JSON.stringify([]));
        db.all("SELECT * FROM orders WHERE username = ? ORDER BY id DESC", [user], (err, rows) => {
            res.end(JSON.stringify(rows || []));
        });
        return;
    }

    if (urlPath === '/api/orders' && req.method === 'POST') {
        const user = getCookieUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Необходима авторизация' }));
        }
        const { items, delivery_address, payment_method, comment, total_price } = await getRequestBody(req);
        if (!items || !delivery_address?.trim() || !total_price) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ status: 'error', message: 'Заполните адрес доставки!' }));
        }
        db.run(
            "INSERT INTO orders (username, items, delivery_address, payment_method, comment, total_price) VALUES (?, ?, ?, ?, ?, ?)",
            [user, items, delivery_address.trim(), payment_method || 'Картой онлайн', (comment || '').trim(), Number(total_price)],
            function(err) {
                if (err) {
                    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                    return res.end(JSON.stringify({ status: 'error', message: err.message }));
                }
                res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ status: 'success', orderId: this.lastID }));
            }
        );
        return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'error', message: '404: Не найдено' }));
};

http.createServer(requestHandler).listen(PORT, () => {
    console.log(`Сервер Food Delivery Express запущен на http://localhost:${PORT}`);
});

