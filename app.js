const $ = s => document.querySelector(s);
const S = { token: localStorage.token || '', user: JSON.parse(localStorage.user || 'null'), products: [], cart: JSON.parse(localStorage.cart || '{}'), cat: 'All', signup: false };
const EMO = { Burgers: '🍔', Pizza: '🍕', Sushi: '🍣', Healthy: '🥗', Desserts: '🍰', Drinks: '🥤' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$' + (+n).toFixed(2);
const STATUSES = ['Placed', 'Preparing', 'On the way', 'Delivered', 'Cancelled'];

async function api(path, opts = {}) {
  const r = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(S.token && { Authorization: 'Bearer ' + S.token }) },
    body: opts.body && JSON.stringify(opts.body),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && S.token) { logout(); }
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2500); }
function saveCart() { localStorage.cart = JSON.stringify(S.cart); renderCart(); }

function show(v) {
  document.querySelectorAll('.view').forEach(e => e.hidden = e.id !== v);
  if (v === 'orders') loadOrders($('#orderList'));
  if (v === 'admin') { renderAdmin(); loadOrders($('#adminOrders')); loadUsers(); }
  window.scrollTo(0, 0);
}
function renderNav() {
  $('#nAuth').textContent = S.user ? 'Log out (' + S.user.name.split(' ')[0] + ')' : 'Log in';
  $('#nOrders').hidden = !S.user;
  $('#nAdmin').hidden = !(S.user && S.user.role === 'admin');
}
function logout() { S.token = ''; S.user = null; delete localStorage.token; delete localStorage.user; renderNav(); show('menu'); }

/* ---------- menu ---------- */
async function loadProducts() {
  S.products = await api('/products');
  renderChips(); renderGrid(); renderCart();
}
function renderChips() {
  const cats = ['All', ...new Set(S.products.map(p => p.category))];
  $('#chips').innerHTML = cats.map(c => `<button class="chip ${c === S.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}
function thumb(p) {
  return p.image_url ? `<div class="thumb" style="background-image:url('${esc(encodeURI(p.image_url))}')"></div>`
                     : `<div class="thumb">${EMO[p.category] || '🍽️'}</div>`;
}
function renderGrid() {
  const list = S.products.filter(p => S.cat === 'All' || p.category === S.cat);
  $('#grid').innerHTML = list.length ? list.map(p => `
    <article class="card">${thumb(p)}<div class="body">
      <h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>
      <div class="row"><span class="price">${money(p.price)}</span><button class="add" data-add="${p.id}">Add to cart</button></div>
    </div></article>`).join('') : '<p class="empty">No dishes in this category yet.</p>';
}

/* ---------- cart ---------- */
function renderCart() {
  const rows = Object.entries(S.cart).map(([id, q]) => ({ p: S.products.find(x => x.id == id), q })).filter(r => r.p);
  const total = rows.reduce((s, r) => s + r.p.price * r.q, 0);
  $('#cCount').textContent = rows.reduce((s, r) => s + r.q, 0);
  $('#cTotal').textContent = money(total);
  $('#cartItems').innerHTML = rows.length ? rows.map(r => `
    <div class="line"><div><b>${esc(r.p.name)}</b><br><small>${money(r.p.price)}</small></div>
    <div class="qty"><button data-dec="${r.p.id}" aria-label="Remove one">−</button><span>${r.q}</span><button data-add="${r.p.id}" aria-label="Add one">+</button></div></div>`).join('')
    : '<p class="empty">Your cart is empty. Add something tasty from the menu.</p>';
}
function toggleCart(open) { $('#drawer').classList.toggle('open', open); $('#veil').hidden = !open; }
async function checkout() {
  if (!S.user) return openAuth();
  const items = Object.entries(S.cart).map(([id, qty]) => ({ id: +id, qty }));
  const address = $('#addr').value.trim();
  if (!items.length) return toast('Your cart is empty');
  if (!address) return toast('Enter a delivery address');
  try {
    const o = await api('/orders', { method: 'POST', body: { items, address } });
    S.cart = {}; saveCart(); toggleCart(false); toast('Order #' + o.id + ' placed!'); show('orders');
  } catch (e) { toast(e.message); }
}

/* ---------- auth ---------- */
function openAuth() { toggleCart(false); $('#aErr').textContent = ''; $('#authDlg').showModal(); }
function setMode(signup) {
  S.signup = signup;
  $('#authTitle').textContent = signup ? 'Create account' : 'Log in';
  $('#aName').hidden = !signup; $('#aName').required = signup;
  $('#aSwap').textContent = signup ? 'Have an account? Log in' : 'New here? Create an account';
}
async function submitAuth(e) {
  e.preventDefault();
  try {
    const d = await api(S.signup ? '/register' : '/login', { method: 'POST', body: { name: $('#aName').value, email: $('#aEmail').value, password: $('#aPass').value } });
    S.token = localStorage.token = d.token; S.user = d.user; localStorage.user = JSON.stringify(d.user);
    $('#authDlg').close(); $('#authForm').reset(); renderNav(); toast('Welcome, ' + d.user.name.split(' ')[0] + '!');
  } catch (err) { $('#aErr').textContent = err.message; }
}

/* ---------- orders ---------- */
async function loadOrders(el) {
  if (!S.user) return;
  const isAdmin = S.user.role === 'admin' && el.id === 'adminOrders';
  const rows = await api('/orders');
  el.innerHTML = rows.length ? rows.map(o => `
    <div class="item"><div><b>Order #${o.id}</b> ${isAdmin ? '· ' + esc(o.customer) : ''}
      <small>${esc(o.items)}</small><small>${esc(o.address)} · ${new Date(o.created_at).toLocaleString()}</small></div>
      <div><b>${money(o.total)}</b> ${isAdmin
        ? `<select data-status="${o.id}">${STATUSES.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`
        : `<span class="tag">${esc(o.status)}</span>`}</div></div>`).join('') : '<p class="empty">No orders yet.</p>';
}

/* ---------- admin ---------- */
function renderAdmin() {
  $('#adminList').innerHTML = S.products.map(p => `
    <div class="item"><div><b>${esc(p.name)}</b><small>${esc(p.category)} · ${money(p.price)}</small></div>
    <button class="del" data-del="${p.id}">Remove</button></div>`).join('');
}
async function loadUsers() {
  try {
    const rows = await api('/users');
    $('#userList').innerHTML = rows.map(u => `
      <div class="item"><div><b>${esc(u.name)}</b><small>${esc(u.email)}</small></div>
      <span class="tag">${u.role === 'admin' ? 'Admin' : 'Customer'}</span></div>`).join('');
  } catch (err) { toast(err.message); }
}
async function createUser(e) {
  e.preventDefault();
  try {
    await api('/users', { method: 'POST', body: { name: $('#uName').value, email: $('#uEmail').value, password: $('#uPass').value, role: $('#uRole').value } });
    $('#uForm').reset(); await loadUsers(); toast('User created');
  } catch (err) { toast(err.message); }
}
async function addProduct(e) {
  e.preventDefault();
  try {
    await api('/products', { method: 'POST', body: { name: $('#pName').value, price: $('#pPrice').value, category: $('#pCat').value, image_url: $('#pImg').value, description: $('#pDesc').value } });
    $('#pForm').reset(); await loadProducts(); renderAdmin(); toast('Product added');
  } catch (err) { toast(err.message); }
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const t = e.target;
  if (t.dataset.v) { e.preventDefault(); show(t.dataset.v); }
  if (t.dataset.cat) { S.cat = t.dataset.cat; renderChips(); renderGrid(); }
  if (t.dataset.add) { S.cart[t.dataset.add] = (S.cart[t.dataset.add] || 0) + 1; saveCart(); if (t.classList.contains('add')) toast('Added to cart'); }
  if (t.dataset.dec) { const id = t.dataset.dec; if (--S.cart[id] <= 0) delete S.cart[id]; saveCart(); }
  if (t.dataset.del && confirm('Remove this product from the menu?')) { await api('/products/' + t.dataset.del, { method: 'DELETE' }); await loadProducts(); renderAdmin(); }
});
document.addEventListener('change', async e => {
  if (e.target.dataset.status) { await api('/orders/' + e.target.dataset.status, { method: 'PATCH', body: { status: e.target.value } }); toast('Status updated'); }
});
$('#nAuth').onclick = () => S.user ? logout() : openAuth();
$('#nCart').onclick = () => toggleCart(true);
$('#veil').onclick = () => toggleCart(false);
$('#checkout').onclick = checkout;
$('#aSwap').onclick = () => setMode(!S.signup);
$('#aClose').onclick = () => $('#authDlg').close();
$('#authForm').onsubmit = submitAuth;
$('#pForm').onsubmit = addProduct;
$('#uForm').onsubmit = createUser;

renderNav(); loadProducts().catch(() => toast('Could not load the menu. Is the server running?'));
