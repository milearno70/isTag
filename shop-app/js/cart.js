/* cart.js: səbət məntiqi. Məlumat "cart" açarında saxlanılır. */
(function (global) {
  'use strict';

  function notify() {
    if (global.UI) UI.updateCartBadge();
  }

  var Cart = {
    get: function () { return Store.getCart(); },

    count: function () {
      return Store.getCart().reduce(function (sum, i) { return sum + (Number(i.quantity) || 0); }, 0);
    },

    total: function () {
      return Store.getCart().reduce(function (sum, i) {
        return sum + (Number(i.price) || 0) * (Number(i.quantity) || 0);
      }, 0);
    },

    add: function (productId, qty) {
      qty = Math.max(1, parseInt(qty, 10) || 1);
      var product = Store.getProduct(productId);
      if (!product) return { ok: false, message: 'Məhsul tapılmadı' };
      var stock = Number(product.stock) || 0;
      if (stock <= 0) return { ok: false, message: 'Bu məhsul stokda yoxdur' };

      var cart = Store.getCart();
      var item = cart.find(function (i) { return String(i.productId) === String(product.id); });
      var current = item ? item.quantity : 0;
      if (current + qty > stock) {
        return { ok: false, message: 'Stokda cəmi ' + stock + ' ədəd var' };
      }
      if (item) {
        item.quantity = current + qty;
        item.name = product.name;
        item.price = product.price;
        item.image = product.image;
      } else {
        cart.push({
          productId: product.id,
          name: product.name,
          price: product.price,
          image: product.image,
          quantity: qty
        });
      }
      Store.saveCart(cart);
      notify();
      return { ok: true, message: '"' + product.name + '" səbətə əlavə olundu' };
    },

    setQuantity: function (productId, qty) {
      var cart = Store.getCart();
      var item = cart.find(function (i) { return String(i.productId) === String(productId); });
      if (!item) return { ok: false, message: 'Məhsul səbətdə yoxdur' };
      qty = parseInt(qty, 10);
      if (!qty || qty < 1) qty = 1; // 1-dən aşağı düşmür
      var product = Store.getProduct(productId);
      if (product && qty > Number(product.stock)) {
        return { ok: false, message: 'Stokda cəmi ' + product.stock + ' ədəd var' };
      }
      item.quantity = qty;
      Store.saveCart(cart);
      notify();
      return { ok: true };
    },

    remove: function (productId) {
      var cart = Store.getCart().filter(function (i) { return String(i.productId) !== String(productId); });
      Store.saveCart(cart);
      notify();
    },

    clear: function () {
      Store.saveCart([]);
      notify();
    }
  };

  global.Cart = Cart;
})(window);
