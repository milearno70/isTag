/* shop.js: shop.html (axtarış + kateqoriya filtri, birlikdə işləyir) */
(function () {
  'use strict';

  var state = { query: '', category: 'Hamısı' };

  function norm(s) { return String(s || '').toLocaleLowerCase('az'); }

  function renderChips(products) {
    var box = document.getElementById('category-chips');
    var cats = ['Hamısı'];
    products.forEach(function (p) { if (cats.indexOf(p.category) === -1) cats.push(p.category); });
    if (cats.indexOf(state.category) === -1) state.category = 'Hamısı';
    box.innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip' + (c === state.category ? ' active' : '') + '" data-cat="' + UI.esc(c) + '">' + UI.esc(c) + '</button>';
    }).join('');
  }

  function renderGrid() {
    var products = Store.getProducts();
    var q = norm(state.query.trim());
    var list = products.filter(function (p) {
      var okCat = state.category === 'Hamısı' || p.category === state.category;
      var okQ = !q || norm(p.name).indexOf(q) !== -1;
      return okCat && okQ;
    });

    var grid = document.getElementById('product-grid');
    var empty = document.getElementById('no-results');
    var count = document.getElementById('result-count');

    grid.innerHTML = list.map(UI.productCard).join('');
    empty.hidden = list.length > 0;
    grid.hidden = list.length === 0;
    count.textContent = list.length + ' məhsul tapıldı';
    count.hidden = list.length === 0;
  }

  function init() {
    var products = Store.getProducts();

    var params = new URLSearchParams(location.search);
    var urlCat = params.get('category');
    if (urlCat) state.category = urlCat;
    var urlQ = params.get('q');
    if (urlQ) state.query = urlQ;

    var search = document.getElementById('search-input');
    search.value = state.query;
    search.addEventListener('input', function () {
      state.query = search.value;
      renderGrid();
    });

    document.getElementById('category-chips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.category = btn.getAttribute('data-cat');
      renderChips(Store.getProducts());
      renderGrid();
    });

    document.getElementById('reset-filters').addEventListener('click', function () {
      state.query = '';
      state.category = 'Hamısı';
      search.value = '';
      renderChips(Store.getProducts());
      renderGrid();
    });

    UI.bindAddToCart(document.getElementById('product-grid'));
    renderChips(products);
    renderGrid();

    /* Admin başqa tabda məhsul dəyişəndə siyahı yenilənsin */
    window.addEventListener('storage', function (e) {
      if (e.key === Store.KEYS.products) { renderChips(Store.getProducts()); renderGrid(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
