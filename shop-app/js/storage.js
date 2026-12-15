/* storage.js: LocalStorage "verilənlər bazası". Bütün səhifələr eyni açarlardan istifadə edir. */
(function (global) {
  'use strict';

  var KEYS = {
    users: 'users',
    currentUser: 'currentUser',
    products: 'products',
    cart: 'cart',
    messages: 'messages'
  };

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false; // yaddaş dolu ola bilər
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* Nümunə şəkli: xarici sayta ehtiyac olmasın deyə SVG data URI */
  function placeholder(label, c1, c2) {
    var initial = (label || '?').trim().charAt(0).toUpperCase();
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
      '<rect width="600" height="600" fill="url(#g)"/>' +
      '<text x="300" y="360" font-family="Arial,sans-serif" font-size="220" font-weight="700" ' +
      'fill="rgba(255,255,255,.85)" text-anchor="middle">' + initial + '</text></svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  var SEED_PRODUCTS = [
    { name: 'Simsiz qulaqlıq Pro', price: 129.9, category: 'Elektronika', stock: 25, c: ['#4f46e5', '#7c3aed'],
      description: 'Aktiv səs-küy bağlama, 30 saat batareya ömrü və sürətli şarj dəstəyi olan simsiz qulaqlıq.' },
    { name: 'Smart saat Active', price: 199, category: 'Elektronika', stock: 18, c: ['#0ea5e9', '#2563eb'],
      description: 'Ürək ritmi, yuxu və idman izləmə, 7 günlük batareya və su keçirməyən gövdə.' },
    { name: 'Portativ dinamik', price: 59.5, category: 'Elektronika', stock: 40, c: ['#14b8a6', '#0f766e'],
      description: 'Yüngül, suya davamlı Bluetooth dinamik. Güclü bas və 12 saat fasiləsiz səs.' },
    { name: 'Pambıq polo köynək', price: 34.9, category: 'Geyim', stock: 60, c: ['#f97316', '#ea580c'],
      description: '100% pambıqdan, gün ərzində rahat geyinmək üçün klassik kəsimli polo köynək.' },
    { name: 'Qış gödəkçəsi', price: 149, category: 'Geyim', stock: 12, c: ['#475569', '#1e293b'],
      description: 'Su itələyən qumaş, isti astar və çıxarıla bilən kapüşon. Soyuq havalar üçün ideal.' },
    { name: 'Idman ayaqqabısı Run X', price: 89.9, category: 'Ayaqqabı', stock: 30, c: ['#ef4444', '#b91c1c'],
      description: 'Yüngül, rahat daban amortizasiyalı və nəfəs alan üst hissəli qaçış ayaqqabısı.' },
    { name: 'Dəri çiyin çantası', price: 119, category: 'Aksesuar', stock: 9, c: ['#a16207', '#78350f'],
      description: 'Təbii dəridən, geniş daxili bölmələri olan şık gündəlik çanta.' },
    { name: 'Keramik qəhvə fincanı dəsti', price: 27.5, category: 'Ev', stock: 50, c: ['#ec4899', '#be185d'],
      description: 'Əl işi görünüşlü, qatla bilinən, 4 ədədlik keramik fincan dəsti.' }
  ];

  function seedProducts() {
    var list = read(KEYS.products, null);
    if (Array.isArray(list) && list.length) return;
    var seeded = SEED_PRODUCTS.map(function (p) {
      return {
        id: uid(),
        name: p.name,
        price: p.price,
        category: p.category,
        image: placeholder(p.name, p.c[0], p.c[1]),
        description: p.description,
        stock: p.stock
      };
    });
    write(KEYS.products, seeded);
  }

  /* İlk açılışda sayt idarə oluna bilsin deyə demo admin hesabı yaradılır. */
  function seedUsers() {
    var users = read(KEYS.users, null);
    if (Array.isArray(users) && users.length) return;
    write(KEYS.users, [
      { id: uid(), username: 'Admin', email: 'admin@shop.az', password: 'admin123', role: 'admin' }
    ]);
  }

  function init() {
    seedProducts();
    seedUsers();
    if (!Array.isArray(read(KEYS.cart, []))) write(KEYS.cart, []);
  }

  global.Store = {
    KEYS: KEYS,
    read: read,
    write: write,
    uid: uid,
    placeholder: placeholder,
    init: init,
    getProducts: function () { var p = read(KEYS.products, []); return Array.isArray(p) ? p : []; },
    saveProducts: function (list) { return write(KEYS.products, list); },
    getProduct: function (id) {
      return this.getProducts().find(function (p) { return String(p.id) === String(id); }) || null;
    },
    getUsers: function () { var u = read(KEYS.users, []); return Array.isArray(u) ? u : []; },
    saveUsers: function (list) { return write(KEYS.users, list); },
    getCurrentUser: function () { return read(KEYS.currentUser, null); },
    getCart: function () { var c = read(KEYS.cart, []); return Array.isArray(c) ? c : []; },
    saveCart: function (list) { return write(KEYS.cart, list); }
  };

  init();
})(window);
