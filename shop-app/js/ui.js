/* ui.js: Toast, modal, navbar/footer, ortaq köməkçilər. */
(function (global) {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return ESC[ch]; });
  }

  function formatPrice(n) {
    return (Number(n) || 0).toFixed(2) + ' ₼';
  }

  /* ---------- Toast ---------- */
  function toast(message, type) {
    var box = document.getElementById('toast-container');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast-container';
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.textContent = message;
    box.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 300);
    }, 3000);
  }

  /* ---------- Təsdiq pəncərəsi (confirm() əvəzinə) ---------- */
  function confirmDialog(text, okLabel) {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true">' +
        '<p class="modal-text">' + esc(text) + '</p>' +
        '<div class="modal-actions">' +
        '<button type="button" class="btn btn-outline" data-act="no">Ləğv et</button>' +
        '<button type="button" class="btn btn-danger" data-act="yes">' + esc(okLabel || 'Təsdiq et') + '</button>' +
        '</div></div>';
      function close(result) {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(result);
      }
      function onKey(e) { if (e.key === 'Escape') close(false); }
      overlay.addEventListener('click', function (e) {
        var act = e.target.getAttribute && e.target.getAttribute('data-act');
        if (act === 'yes') close(true);
        else if (act === 'no' || e.target === overlay) close(false);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      overlay.querySelector('[data-act="yes"]').focus();
    });
  }

  /* ---------- Navbar ---------- */
  var CART_ICON =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/>' +
    '<circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>';

  function currentPage() {
    var p = location.pathname.split('/').pop();
    return p || 'index.html';
  }

  function navLink(href, label, page) {
    var active = page === href || (href === 'shop.html' && page === 'product-detail.html');
    return '<a href="' + href + '"' + (active ? ' class="active" aria-current="page"' : '') + '>' + label + '</a>';
  }

  function renderHeader() {
    var host = document.getElementById('site-header');
    if (!host) return;
    var page = currentPage();
    var user = Store.getCurrentUser();

    var auth;
    if (user) {
      auth =
        '<span class="nav-user">Salam, <strong>' + esc(user.username) + '</strong></span>' +
        (user.role === 'admin' ? '<a class="btn btn-outline btn-sm" href="admin.html">Admin Panel</a>' : '') +
        '<button type="button" class="btn btn-primary btn-sm" id="logout-btn">Çıxış</button>';
    } else {
      auth =
        '<a class="btn btn-outline btn-sm" href="login.html">Daxil ol</a>' +
        '<a class="btn btn-primary btn-sm" href="register.html">Qeydiyyat</a>';
    }

    host.innerHTML =
      '<div class="container nav-bar">' +
      '<a class="logo" href="index.html">Shop<span>App</span></a>' +
      '<button type="button" class="nav-toggle" id="nav-toggle" aria-label="Menyunu aç" aria-expanded="false">' +
      '<span></span><span></span><span></span></button>' +
      '<nav class="nav-menu" id="nav-menu">' +
      '<div class="nav-links">' +
      navLink('index.html', 'Ana səhifə', page) +
      navLink('shop.html', 'Məhsullar', page) +
      navLink('contact.html', 'Əlaqə', page) +
      '</div>' +
      '<div class="nav-auth">' + auth + '</div>' +
      '</nav>' +
      '<a class="cart-link" href="cart.html" aria-label="Səbət">' + CART_ICON +
      '<span class="cart-badge" id="cart-badge" hidden>0</span></a>' +
      '</div>';

    var toggle = document.getElementById('nav-toggle');
    var menu = document.getElementById('nav-menu');
    toggle.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      toggle.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });

    var logout = document.getElementById('logout-btn');
    if (logout) {
      logout.addEventListener('click', function () {
        Auth.logout();
        renderHeader();
        updateCartBadge();
        toast('Hesabdan çıxış etdiniz', 'info');
        if (page === 'admin.html') location.href = 'index.html';
      });
    }
    updateCartBadge();
  }

  function updateCartBadge() {
    var badge = document.getElementById('cart-badge');
    if (!badge) return;
    var count = Cart.count();
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = count === 0;
  }

  function renderFooter() {
    var host = document.getElementById('site-footer');
    if (!host) return;
    host.innerHTML =
      '<div class="container footer-grid">' +
      '<div><a class="logo logo-light" href="index.html">Shop<span>App</span></a>' +
      '<p>Keyfiyyətli məhsullar, əlverişli qiymətlər və rahat alış-veriş təcrübəsi.</p></div>' +
      '<div><h4>Səhifələr</h4><ul>' +
      '<li><a href="index.html">Ana səhifə</a></li><li><a href="shop.html">Məhsullar</a></li>' +
      '<li><a href="cart.html">Səbət</a></li><li><a href="contact.html">Əlaqə</a></li></ul></div>' +
      '<div><h4>Hesab</h4><ul>' +
      '<li><a href="login.html">Daxil ol</a></li><li><a href="register.html">Qeydiyyat</a></li></ul></div>' +
      '</div><div class="container footer-bottom">&copy; ' + new Date().getFullYear() + ' ShopApp. Bütün hüquqlar qorunur.</div>';
  }

  /* Məhsul kartı (index və shop-da ortaq) */
  function productCard(p) {
    var out = Number(p.stock) <= 0;
    return (
      '<article class="card product-card">' +
      '<a class="card-img" href="product-detail.html?id=' + encodeURIComponent(p.id) + '">' +
      '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" data-fallback="' + esc(p.name) + '"></a>' +
      '<div class="card-body">' +
      '<span class="tag">' + esc(p.category) + '</span>' +
      '<h3 class="card-title"><a href="product-detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.name) + '</a></h3>' +
      '<div class="card-foot"><span class="price">' + formatPrice(p.price) + '</span>' +
      '<button type="button" class="btn btn-primary btn-sm" data-add="' + esc(p.id) + '"' + (out ? ' disabled' : '') + '>' +
      (out ? 'Stokda yoxdur' : 'Səbətə əlavə et') + '</button></div>' +
      '</div></article>'
    );
  }

  /* Şəkil yüklənməsə, nümunə şəkli göstər */
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.hasAttribute('data-fallback') && !img.dataset.failed) {
      img.dataset.failed = '1';
      img.src = Store.placeholder(img.getAttribute('data-fallback'), '#94a3b8', '#475569');
    }
  }, true);

  /* Səbətə əlavə et düymələri üçün ortaq dinləyici */
  function bindAddToCart(container) {
    container.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-add]');
      if (!btn || btn.disabled) return;
      var res = Cart.add(btn.getAttribute('data-add'), 1);
      toast(res.message, res.ok ? 'success' : 'error');
    });
  }

  /* Formada sahə xətası göstər / təmizlə */
  function setFieldError(input, message) {
    var field = input.closest('.field');
    if (!field) return;
    var err = field.querySelector('.error-text');
    if (!err) {
      err = document.createElement('small');
      err.className = 'error-text';
      field.appendChild(err);
    }
    err.textContent = message || '';
    field.classList.toggle('has-error', !!message);
  }

  function clearErrors(form) {
    form.querySelectorAll('.field').forEach(function (f) {
      f.classList.remove('has-error');
      var err = f.querySelector('.error-text');
      if (err) err.textContent = '';
    });
    var alertBox = form.querySelector('.form-alert');
    if (alertBox) { alertBox.hidden = true; alertBox.textContent = ''; }
  }

  function formAlert(form, message) {
    var box = form.querySelector('.form-alert');
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
  }

  function init() {
    renderHeader();
    renderFooter();
  }

  global.UI = {
    esc: esc,
    formatPrice: formatPrice,
    toast: toast,
    confirm: confirmDialog,
    renderHeader: renderHeader,
    updateCartBadge: updateCartBadge,
    productCard: productCard,
    bindAddToCart: bindAddToCart,
    setFieldError: setFieldError,
    clearErrors: clearErrors,
    formAlert: formAlert,
    init: init
  };

  /* Başqa tabda səbət/istifadəçi dəyişəndə navbar yenilənsin */
  window.addEventListener('storage', function (e) {
    if (e.key === Store.KEYS.cart) updateCartBadge();
    if (e.key === Store.KEYS.currentUser) renderHeader();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
