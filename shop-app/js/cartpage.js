/* cartpage.js: cart.html */
(function () {
  'use strict';

  function render() {
    var cart = Cart.get();
    var layout = document.getElementById('cart-layout');
    var empty = document.getElementById('cart-empty');
    var list = document.getElementById('cart-list');

    if (!cart.length) {
      list.innerHTML = '';
      layout.hidden = true;
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    layout.hidden = false;

    list.innerHTML = cart.map(function (i) {
      var line = (Number(i.price) || 0) * (Number(i.quantity) || 0);
      var id = UI.esc(i.productId);
      return (
        '<div class="cart-item" data-id="' + id + '">' +
        '<a href="product-detail.html?id=' + encodeURIComponent(i.productId) + '"><img src="' + UI.esc(i.image) + '" alt="' + UI.esc(i.name) + '" data-fallback="' + UI.esc(i.name) + '"></a>' +
        '<div><h3><a href="product-detail.html?id=' + encodeURIComponent(i.productId) + '">' + UI.esc(i.name) + '</a></h3>' +
        '<p class="unit">Vahid qiymət: ' + UI.formatPrice(i.price) + '</p>' +
        '<div class="qty"><button type="button" data-act="dec" aria-label="Azalt"' + (i.quantity <= 1 ? ' disabled' : '') + '>−</button>' +
        '<input type="number" value="' + i.quantity + '" min="1" data-act="set" aria-label="Miqdar">' +
        '<button type="button" data-act="inc" aria-label="Artır">+</button></div></div>' +
        '<div class="cart-item-side"><div class="line-total">' + UI.formatPrice(line) + '</div>' +
        '<button type="button" class="link-remove" data-act="remove">Sil</button></div>' +
        '</div>'
      );
    }).join('');

    var count = Cart.count();
    document.getElementById('sum-count').textContent = count;
    document.getElementById('sum-subtotal').textContent = UI.formatPrice(Cart.total());
    document.getElementById('sum-total').textContent = UI.formatPrice(Cart.total());
  }

  function currentQty(id) {
    var item = Cart.get().find(function (i) { return String(i.productId) === String(id); });
    return item ? item.quantity : 1;
  }

  function init() {
    var list = document.getElementById('cart-list');

    list.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn || btn.tagName === 'INPUT') return;
      var row = btn.closest('.cart-item');
      var id = row.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'inc') {
        var r = Cart.setQuantity(id, currentQty(id) + 1);
        if (!r.ok) UI.toast(r.message, 'error');
      } else if (act === 'dec') {
        Cart.setQuantity(id, Math.max(1, currentQty(id) - 1));
      } else if (act === 'remove') {
        Cart.remove(id);
        UI.toast('Məhsul səbətdən silindi', 'info');
      }
      render();
    });

    list.addEventListener('change', function (e) {
      if (e.target.getAttribute('data-act') !== 'set') return;
      var id = e.target.closest('.cart-item').getAttribute('data-id');
      var r = Cart.setQuantity(id, e.target.value);
      if (!r.ok) UI.toast(r.message, 'error');
      render();
    });

    document.getElementById('clear-cart').addEventListener('click', function () {
      UI.confirm('Səbətdəki bütün məhsullar silinsin?', 'Hamısını sil').then(function (yes) {
        if (!yes) return;
        Cart.clear();
        render();
      });
    });

    document.getElementById('checkout-btn').addEventListener('click', function () {
      if (!Auth.current()) {
        UI.toast('Sifariş üçün əvvəlcə daxil olun', 'error');
        setTimeout(function () { location.href = 'login.html'; }, 900);
        return;
      }
      Cart.clear();
      render();
      UI.toast('Sifarişiniz qəbul edildi. Təşəkkür edirik!', 'success');
    });

    window.addEventListener('storage', function (e) { if (e.key === Store.KEYS.cart) render(); });
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
