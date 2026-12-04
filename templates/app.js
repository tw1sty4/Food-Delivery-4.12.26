function getCart() {
    try { return JSON.parse(localStorage.getItem('bp_cart') || '[]'); } catch { return []; }
}

function saveCart(cart) {
    localStorage.setItem('bp_cart', JSON.stringify(cart));
    updateCartBadge();
}

function updateCartBadge() {
    const badge = document.getElementById('nav-cart-badge');
    if (!badge) return;
    badge.textContent = getCart().reduce((sum, item) => sum + item.qty, 0);
}

window.addToCart = function(id, name, price, imageUrl) {
    const cart = getCart();
    const existing = cart.find(item => item.id === id);
    if (existing) existing.qty += 1;
    else cart.push({ id, name, price, imageUrl, qty: 1 });
    saveCart(cart);
};

window.changeQty = function(index, delta) {
    const cart = getCart();
    if (!cart[index]) return;
    cart[index].qty += delta;
    if (cart[index].qty <= 0) cart.splice(index, 1);
    saveCart(cart);
    renderCartPage();
};

function setFieldError(groupId, errId, message) {
    const group = document.getElementById(groupId);
    const errSpan = document.getElementById(errId);
    if (!group || !errSpan) return;
    if (message) {
        group.classList.remove('has-error');
        void group.offsetWidth;
        group.classList.add('has-error');
        errSpan.textContent = message;
    } else {
        group.classList.remove('has-error');
        errSpan.textContent = '';
    }
}

function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark-theme', isDark);
    localStorage.setItem('site_theme', isDark ? 'dark' : 'light');
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = isDark ? '☀️ Светлая тема' : '🌙 Тёмная тема';
}

function initAuthPage() {
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const tabReset = document.getElementById('tab-reset');
    const groupSecret = document.getElementById('group-secret');
    const passwordLabel = document.getElementById('password-label');
    const authSubmitBtn = document.getElementById('auth-submit-btn');
    const errorText = document.getElementById('auth-error');

    const usernameInput = document.getElementById('auth-username');
    const passwordInput = document.getElementById('auth-password');
    const secretInput = document.getElementById('auth-secret');
    const eyeBtn = document.getElementById('toggle-password-eye');

    let currentMode = 'login';

    eyeBtn.addEventListener('click', () => {
        const isHidden = passwordInput.type === 'password';
        passwordInput.type = isHidden ? 'text' : 'password';
        eyeBtn.textContent = isHidden ? '🙈' : '👁️';
    });

    usernameInput.addEventListener('input', () => setFieldError('group-username', 'err-username', ''));
    passwordInput.addEventListener('input', () => setFieldError('group-password', 'err-password', ''));
    secretInput.addEventListener('input', () => setFieldError('group-secret', 'err-secret', ''));

    function setAuthMode(mode) {
        currentMode = mode;
        setFieldError('group-username', 'err-username', '');
        setFieldError('group-password', 'err-password', '');
        setFieldError('group-secret', 'err-secret', '');
        errorText.textContent = '';
        errorText.style.color = 'var(--error-color)';

        tabLogin.classList.toggle('active', mode === 'login');
        tabRegister.classList.toggle('active', mode === 'register');
        tabReset.classList.toggle('active', mode === 'reset');

        if (mode === 'login') {
            groupSecret.classList.add('hidden');
            passwordLabel.textContent = 'Пароль';
            authSubmitBtn.textContent = 'Войти в аккаунт';
        } else if (mode === 'register') { groupSecret.classList.remove('hidden'); groupSecret.style.order = '3'; document.getElementById('group-password').style.order = '2'; passwordLabel.textContent = 'Придумайте пароль'; authSubmitBtn.textContent = 'Создать аккаунт'; } else if (mode === 'reset') { groupSecret.classList.remove('hidden'); groupSecret.style.order = '2'; document.getElementById('group-password').style.order = '3'; passwordLabel.textContent = 'Новый пароль'; authSubmitBtn.textContent = 'Сохранить новый пароль'; }
    }

    tabLogin.addEventListener('click', () => setAuthMode('login'));
    tabRegister.addEventListener('click', () => setAuthMode('register'));
    tabReset.addEventListener('click', () => setAuthMode('reset'));

    authSubmitBtn.addEventListener('click', async () => {
        setFieldError('group-username', 'err-username', '');
        setFieldError('group-password', 'err-password', '');
        setFieldError('group-secret', 'err-secret', '');
        errorText.textContent = '';

        const username = usernameInput.value.trim();
        const password = passwordInput.value.trim();
        const secretWord = secretInput.value.trim();

        let hasError = false;
        if (!username) { setFieldError('group-username', 'err-username', 'Пожалуйста, введите логин'); hasError = true; }
        if (!password) { setFieldError('group-password', 'err-password', 'Пожалуйста, введите пароль'); hasError = true; }
        if (currentMode !== 'login' && !secretWord) { setFieldError('group-secret', 'err-secret', 'Укажите кодовое слово'); hasError = true; }
        if (hasError) return;

        const currentTheme = document.body.classList.contains('dark-theme') ? 'dark' : 'light';
        let url = '/api/login';
        let payload = { username, password };

        if (currentMode === 'register') { url = '/api/register'; payload = { username, password, secretWord, theme: currentTheme }; }
        else if (currentMode === 'reset') { url = '/api/reset-password'; payload = { username, secretWord, newPassword: password }; }

        try {
            const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            const data = await res.json();
            if (!res.ok) { errorText.style.color = 'var(--error-color)'; errorText.textContent = data.message || 'Ошибка запроса'; return; }

            if (currentMode === 'reset') {
                setAuthMode('login');
                passwordInput.value = '';
                errorText.style.color = '#28a745';
                errorText.textContent = data.message;
            } else {
                if (data.theme) applyTheme(data.theme);
                localStorage.setItem('bp_username', data.username || username); window.location.href = '/catalog.html';
            }
        } catch {
            errorText.textContent = 'Нет соединения с сервером.';
        }
    });
}
async function loadCatalogPage() {
    const res = await fetch('/api/restaurant-menu');
    if (!res.ok) return;
    const { restaurant } = await res.json();
    if (!restaurant) return;
    document.getElementById('rest-name').textContent = restaurant.name;
    document.getElementById('rest-desc').textContent = restaurant.description;
    document.getElementById('rest-address').textContent = restaurant.address;
    document.getElementById('rest-rating').textContent = restaurant.rating;
}

async function loadMenuPage() {
    const res = await fetch('/api/restaurant-menu');
    if (!res.ok) return;
    const { dishes } = await res.json();
    const grid = document.getElementById('dishes-grid');
    grid.innerHTML = '';

    dishes.forEach(dish => {
        const card = document.createElement('div');
        card.className = 'card dish-card';
        card.innerHTML = `
            <div>
                <img src="${dish.image_url}" alt="${dish.name}" class="restaurant-img">
                <h3 style="margin: 0 0 8px 0; font-size: 20px;">${dish.name}</h3>
                <p style="margin: 0; color: var(--muted-text); font-size: 14px; line-height: 1.45;">${dish.description}</p>
            </div>
            <div>
                <div class="dish-meta">
                    <span class="dish-weight">${dish.weight || ''}</span>
                    <span class="dish-price">${dish.price} ₽</span>
                </div>
                <button type="button" class="menu-btn" onclick="addToCart(${dish.id}, '${dish.name.replace(/'/g, "\\'")}', ${dish.price}, '${dish.image_url}'); this.textContent='✓ Добавлено в корзину'; setTimeout(() => this.textContent='Добавить в корзину', 900);">
                    Добавить в корзину
                </button>
            </div>
        `;
        grid.appendChild(card);
    });
}

function renderCartPage() {
    const listEl = document.getElementById('cart-page-list');
    const summaryEl = document.getElementById('cart-summary-box');
    const totalEl = document.getElementById('cart-page-total');
    if (!listEl) return;

    const cart = getCart();
    if (cart.length === 0) {
        listEl.innerHTML = `
            <div style="text-align: center; padding: 40px 10px; color: var(--muted-text);">
                <div style="font-size: 48px; margin-bottom: 10px;">🛒</div>
                <p style="font-size: 16px; margin-bottom: 18px;">Ваша корзина пока пуста</p>
                <a href="/menu.html" class="main-auth-btn" style="display: inline-block; width: auto; text-decoration: none; padding: 12px 24px;">Выбрать блюда из меню</a>
            </div>
        `;
        summaryEl.classList.add('hidden');
        return;
    }

    let total = 0;
    listEl.innerHTML = '';
    cart.forEach((item, idx) => {
        const itemSum = item.price * item.qty;
        total += itemSum;
        const row = document.createElement('div');
        row.className = 'cart-row';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 14px;">
                <img src="${item.imageUrl}" alt="${item.name}" style="width: 64px; height: 64px; object-fit: cover; border-radius: 10px;">
                <div>
                    <div style="font-weight: 700; font-size: 16px;">${item.name}</div>
                    <div style="color: var(--muted-text); font-size: 13px;">${item.price} ₽ за шт.</div>
                </div>
            </div>
            <div class="qty-controls">
                <button type="button" class="qty-btn" onclick="changeQty(${idx}, -1)">−</button>
                <strong style="min-width: 22px; text-align: center;">${item.qty}</strong>
                <button type="button" class="qty-btn" onclick="changeQty(${idx}, 1)">+</button>
                <strong style="min-width: 75px; text-align: right; margin-left: 8px;">${itemSum} ₽</strong>
            </div>
        `;
        listEl.appendChild(row);
    });

    totalEl.textContent = total;
    summaryEl.classList.remove('hidden');
}

function initCheckoutPage() {
    const cart = getCart();
    if (cart.length === 0) { window.location.href = '/cart.html'; return; }

    const previewEl = document.getElementById('checkout-items-preview');
    const btnTotalEl = document.getElementById('checkout-total-btn');
    const addressInput = document.getElementById('delivery-address');

    let total = 0;
    const lines = cart.map(item => {
        const sum = item.price * item.qty;
        total += sum;
        return `• ${item.name} × ${item.qty} шт. — <strong>${sum} ₽</strong>`;
    });

    previewEl.innerHTML = `<div style="font-weight: 700; margin-bottom: 6px;">Состав заказа:</div>` + lines.join('<br>');
    btnTotalEl.textContent = total;

    addressInput.addEventListener('input', () => setFieldError('group-address', 'err-address', ''));

    document.getElementById('confirm-order-btn').addEventListener('click', async () => {
        const delivery_address = addressInput.value.trim();
        if (!delivery_address) { setFieldError('group-address', 'err-address', 'Укажите улицу, номер дома и квартиру'); return; }

        const payment_method = document.getElementById('payment-method').value;
        const comment = document.getElementById('order-comment').value.trim();
        const items = cart.map(item => `${item.name} (×${item.qty})`).join(', ');

        const res = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items, delivery_address, payment_method, comment, total_price: total })
        });

        if (res.ok) {
            saveCart([]); localStorage.removeItem('bp_username');
            window.location.href = '/orders.html';
        }
    });
}

async function loadOrdersPage() {
    const listEl = document.getElementById('orders-page-list');
    const res = await fetch('/api/orders');
    const orders = await res.json();

    if (!orders || orders.length === 0) {
        listEl.innerHTML = `<div style="text-align: center; padding: 36px 10px; color: var(--muted-text);"><div style="font-size: 42px; margin-bottom: 10px;">📦</div><p>У вас пока нет оформленных заказов.</p></div>`;
        return;
    }

    listEl.innerHTML = '';
    orders.forEach(ord => {
        const card = document.createElement('div');
        card.className = 'order-card';
        card.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <strong style="font-size: 16px;">Заказ №${ord.id}</strong>
                <span class="status-badge">✓ ${ord.status}</span>
            </div>
            <div style="font-size: 14px; margin-bottom: 6px;">🍔 ${ord.items}</div>
            <div style="font-size: 13px; color: var(--muted-text);">📍 Адрес: ${ord.delivery_address} · ${ord.payment_method}</div>
            ${ord.comment ? `<div style="font-size: 13px; color: var(--muted-text);">💬 Комментарий: ${ord.comment}</div>` : ''}
            <div style="margin-top: 10px; font-weight: 700; font-size: 16px;">Сумма: ${ord.total_price} ₽</div>
        `;
        listEl.appendChild(card);
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.body.dataset.page;
    applyTheme(localStorage.getItem('site_theme') || 'light');

    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
        themeBtn.addEventListener('click', () => {
            const nextTheme = document.body.classList.contains('dark-theme') ? 'light' : 'dark';
            applyTheme(nextTheme);
            fetch('/api/save-theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: nextTheme }) });
        });
    }

    if (page === 'auth') { initAuthPage(); return; }

    const meRes = await fetch('/api/me');
    const meData = await meRes.json();
    if (!meData.authenticated) { window.location.href = '/auth.html'; return; }

    const userEl = document.getElementById('user-display-name');
    localStorage.setItem('bp_username', meData.username); if (userEl) userEl.textContent = meData.username;
    updateCartBadge();

    fetch('/api/get-theme').then(r => r.json()).then(d => { if (d.theme) applyTheme(d.theme); });

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            await fetch('/api/logout', { method: 'POST' });
            saveCart([]); localStorage.removeItem('bp_username');
            window.location.href = '/auth.html';
        });
    }

    if (page === 'catalog') loadCatalogPage();
    if (page === 'menu') loadMenuPage();
    if (page === 'cart') renderCartPage();
    if (page === 'checkout') initCheckoutPage();
    if (page === 'orders') loadOrdersPage();
});


