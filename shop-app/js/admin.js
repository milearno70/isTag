/* admin.js: admin.html (məhsul əlavə et, redaktə et, sil). Dəyişikliklər dərhal LocalStorage-a yazılır. */
(function () {
  'use strict';

  var editingId = null;
  var uploadedImage = null; // fayldan seçilən şəkil (data URL)

  function $(id) { return document.getElementById(id); }

  /* Böyük şəkli LocalStorage limitinə sığsın deyə kiçildir */
  function resizeImage(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('img')); };
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function showPreview(src) {
    var prev = $('image-preview');
    if (src) { prev.src = src; prev.hidden = false; }
    else { prev.hidden = true; prev.removeAttribute('src'); }
  }

  function renderStats(products) {
    var totalStock = products.reduce(function (s, p) { return s + (Number(p.stock) || 0); }, 0);
    var cats = {};
    products.forEach(function (p) { cats[p.category] = true; });
    $('stat-products').textContent = products.length;
    $('stat-categories').textContent = Object.keys(cats).length;
    $('stat-stock').textContent = totalStock;

    $('category-list').innerHTML = Object.keys(cats).map(function (c) {
      return '<option value="' + UI.esc(c) + '"></option>';
    }).join('');
  }

  function renderTable() {
    var products = Store.getProducts();
    renderStats(products);
    var body = $('product-rows');
    $('table-empty').hidden = products.length > 0;
    body.innerHTML = products.map(function (p) {
      return (
        '<tr data-id="' + UI.esc(p.id) + '">' +
        '<td><img src="' + UI.esc(p.image) + '" alt="" data-fallback="' + UI.esc(p.name) + '"></td>' +
        '<td class="td-name">' + UI.esc(p.name) + '</td>' +
        '<td>' + UI.esc(p.category) + '</td>' +
        '<td>' + UI.formatPrice(p.price) + '</td>' +
        '<td>' + (Number(p.stock) || 0) + '</td>' +
        '<td><div class="row-actions">' +
        '<button type="button" class="btn btn-outline btn-sm" data-act="edit">Redaktə et</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-act="delete">Sil</button>' +
        '</div></td></tr>'
      );
    }).join('');
  }

  function resetForm() {
    var form = $('product-form');
    form.reset();
    UI.clearErrors(form);
    editingId = null;
    uploadedImage = null;
    showPreview(null);
    $('form-title').textContent = 'Yeni məhsul əlavə et';
    $('submit-btn').textContent = 'Əlavə et';
    $('cancel-btn').hidden = true;
  }

  function startEdit(id) {
    var p = Store.getProduct(id);
    if (!p) return;
    var f = $('product-form').elements;
    UI.clearErrors($('product-form'));
    editingId = p.id;
    uploadedImage = null;
    f.name.value = p.name;
    f.price.value = p.price;
    f.stock.value = p.stock;
    f.category.value = p.category;
    f.description.value = p.description || '';
    // data: şəkilləri URL sahəsində göstərmirik; yeni şəkil seçilməsə köhnəsi qalır
    f.image.value = /^data:/.test(p.image) ? '' : p.image;
    f.imageFile.value = '';
    showPreview(p.image);
    $('form-title').textContent = 'Məhsulu redaktə et';
    $('submit-btn').textContent = 'Yadda saxla';
    $('cancel-btn').hidden = false;
    $('product-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function onSubmit(e) {
    e.preventDefault();
    var form = $('product-form');
    UI.clearErrors(form);
    var f = form.elements;

    var name = f.name.value.trim();
    var price = parseFloat(f.price.value);
    var stock = parseInt(f.stock.value, 10);
    var category = f.category.value.trim();
    var description = f.description.value.trim();
    var imageUrl = f.image.value.trim();
    var ok = true;

    if (!name) { UI.setFieldError(f.name, 'Məhsulun adını daxil edin'); ok = false; }
    if (isNaN(price) || price <= 0) { UI.setFieldError(f.price, 'Qiymət 0-dan böyük olmalıdır'); ok = false; }
    if (isNaN(stock) || stock < 0) { UI.setFieldError(f.stock, 'Stok 0 və ya daha çox olmalıdır'); ok = false; }
    if (!category) { UI.setFieldError(f.category, 'Kateqoriya daxil edin'); ok = false; }
    if (imageUrl && !/^(https?:\/\/|data:image\/)/i.test(imageUrl)) {
      UI.setFieldError(f.image, 'Şəkil linki http:// və ya https:// ilə başlamalıdır'); ok = false;
    }
    if (!ok) return;

    var products = Store.getProducts();
    var existing = editingId ? products.find(function (p) { return String(p.id) === String(editingId); }) : null;

    var image = uploadedImage || imageUrl || (existing ? existing.image : '');
    if (!image) image = Store.placeholder(name, '#4f46e5', '#7c3aed');

    var data = {
      name: name,
      price: Math.round(price * 100) / 100,
      category: category,
      image: image,
      description: description,
      stock: stock
    };

    if (existing) {
      Object.assign(existing, data);
    } else {
      data.id = Store.uid();
      products.push(data);
    }

    if (!Store.saveProducts(products)) {
      UI.toast('Yaddaş dolub. Daha kiçik şəkil seçin', 'error');
      return;
    }
    UI.toast(existing ? 'Məhsul yeniləndi' : 'Məhsul əlavə olundu', 'success');
    resetForm();
    renderTable();
  }

  function onTableClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var id = btn.closest('tr').getAttribute('data-id');
    if (btn.getAttribute('data-act') === 'edit') {
      startEdit(id);
    } else {
      var p = Store.getProduct(id);
      UI.confirm('"' + (p ? p.name : '') + '" məhsulu silinsin? Bu əməliyyat geri qaytarıla bilməz.', 'Sil').then(function (yes) {
        if (!yes) return;
        Store.saveProducts(Store.getProducts().filter(function (x) { return String(x.id) !== String(id); }));
        Cart.remove(id); // silinmiş məhsul səbətdə qalmasın
        if (String(editingId) === String(id)) resetForm();
        renderTable();
        UI.toast('Məhsul silindi', 'success');
      });
    }
  }

  function init() {
    var guard = $('admin-guard');
    var content = $('admin-content');

    if (!Auth.isAdmin()) {
      content.hidden = true;
      guard.hidden = false;
      var user = Auth.current();
      $('guard-text').textContent = user
        ? 'Bu səhifə yalnız adminlər üçündür.'
        : 'Admin panelinə baxmaq üçün admin hesabı ilə daxil olun.';
      $('guard-login').hidden = !!user;
      return;
    }
    guard.hidden = true;
    content.hidden = false;

    $('product-form').addEventListener('submit', onSubmit);
    $('cancel-btn').addEventListener('click', resetForm);
    $('product-rows').addEventListener('click', onTableClick);

    $('image-url').addEventListener('input', function () {
      uploadedImage = null;
      var v = this.value.trim();
      showPreview(/^(https?:\/\/|data:image\/)/i.test(v) ? v : null);
    });

    $('image-file').addEventListener('change', function () {
      var file = this.files && this.files[0];
      var input = this;
      if (!file) return;
      if (!/^image\//.test(file.type)) {
        UI.setFieldError(input, 'Yalnız şəkil faylı seçin');
        return;
      }
      UI.setFieldError(input, '');
      resizeImage(file, 640).then(function (dataUrl) {
        uploadedImage = dataUrl;
        showPreview(dataUrl);
      }).catch(function () {
        UI.setFieldError(input, 'Şəkil oxunmadı, başqa fayl seçin');
      });
    });

    renderTable();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
