/* product.js: product-detail.html (?id=...) */
(function () {
  'use strict';

  function notFound(root) {
    document.title = 'Məhsul tapılmadı | ShopApp';
    root.innerHTML =
      '<div class="empty-state" style="grid-column:1/-1">' +
      '<div class="empty-icon">🔍</div><h2>Məhsul tapılmadı</h2>' +
      '<p>Axtardığınız məhsul silinib və ya link yanlışdır.</p>' +
      '<a class="btn btn-primary" href="shop.html">Məhsullara qayıt</a></div>';
  }

  function init() {
    var root = document.getElementById('detail');
    var id = new URLSearchParams(location.search).get('id');
    var p = id ? Store.getProduct(id) : null;
    if (!p) { notFound(root); return; }

    document.title = p.name + ' | ShopApp';
    var stock = Number(p.stock) || 0;
    var out = stock <= 0;

    root.innerHTML =
      '<div class="detail-img"><img src="' + UI.esc(p.image) + '" alt="' + UI.esc(p.name) + '" data-fallback="' + UI.esc(p.name) + '"></div>' +
      '<div class="detail-info">' +
      '<span class="tag">' + UI.esc(p.category) + '</span>' +
      '<h1>' + UI.esc(p.name) + '</h1>' +
      '<div class="detail-price">' + UI.formatPrice(p.price) + '</div>' +
      '<p class="stock ' + (out ? 'out' : 'in') + '">' + (out ? 'Stokda yoxdur' : 'Stokda var: ' + stock + ' ədəd') + '</p>' +
      '<p class="detail-desc">' + UI.esc(p.description || 'Təsvir əlavə olunmayıb.') + '</p>' +
      '<div class="buy-row">' +
      '<div class="qty"><button type="button" id="qty-minus" aria-label="Azalt">−</button>' +
      '<input type="number" id="qty-input" value="1" min="1" max="' + Math.max(stock, 1) + '" aria-label="Miqdar">' +
      '<button type="button" id="qty-plus" aria-label="Artır">+</button></div>' +
      '<button type="button" class="btn btn-primary btn-lg" id="add-btn"' + (out ? ' disabled' : '') + '>Səbətə əlavə et</button>' +
      '</div></div>';

    var qty = document.getElementById('qty-input');
    function clamp() {
      var v = parseInt(qty.value, 10);
      if (!v || v < 1) v = 1;
      if (v > stock) v = Math.max(stock, 1);
      qty.value = v;
      return v;
    }
    document.getElementById('qty-minus').addEventListener('click', function () { qty.value = (parseInt(qty.value, 10) || 1) - 1; clamp(); });
    document.getElementById('qty-plus').addEventListener('click', function () { qty.value = (parseInt(qty.value, 10) || 1) + 1; clamp(); });
    qty.addEventListener('change', clamp);

    document.getElementById('add-btn').addEventListener('click', function () {
      var res = Cart.add(p.id, clamp());
      UI.toast(res.message, res.ok ? 'success' : 'error');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
