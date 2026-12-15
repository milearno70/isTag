/* home.js: index.html (seçilmiş məhsullar və kateqoriyalar) */
(function () {
  'use strict';

  function render() {
    var products = Store.getProducts();

    var art = document.getElementById('hero-art');
    if (art) {
      art.innerHTML = products.slice(0, 4).map(function (p) {
        return '<img src="' + UI.esc(p.image) + '" alt="' + UI.esc(p.name) + '" data-fallback="' + UI.esc(p.name) + '">';
      }).join('');
    }

    var featured = document.getElementById('featured-grid');
    if (featured) {
      var latest = products.slice(-4).reverse(); // ən son əlavə olunanlar
      featured.innerHTML = latest.length
        ? latest.map(UI.productCard).join('')
        : '<div class="empty-state" style="grid-column:1/-1"><h3>Hələ məhsul yoxdur</h3><p>Admin paneldən məhsul əlavə edin.</p></div>';
      UI.bindAddToCart(featured);
    }

    var catBox = document.getElementById('category-grid');
    if (catBox) {
      var counts = {};
      products.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });
      var names = Object.keys(counts);
      catBox.innerHTML = names.map(function (c) {
        return '<a class="category-card" href="shop.html?category=' + encodeURIComponent(c) + '">' +
          '<strong>' + UI.esc(c) + '</strong><small>' + counts[c] + ' məhsul</small></a>';
      }).join('');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
