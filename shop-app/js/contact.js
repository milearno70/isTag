/* contact.js: contact.html */
(function () {
  'use strict';

  function init() {
    var form = document.getElementById('contact-form');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      UI.clearErrors(form);
      var f = form.elements;
      var name = f.name.value.trim();
      var email = f.email.value.trim();
      var message = f.message.value.trim();
      var ok = true;

      if (!name) { UI.setFieldError(f.name, 'Adınızı daxil edin'); ok = false; }
      if (!email) { UI.setFieldError(f.email, 'Email daxil edin'); ok = false; }
      else if (!Auth.isEmail(email)) { UI.setFieldError(f.email, 'Email formatı yanlışdır'); ok = false; }
      if (!message) { UI.setFieldError(f.message, 'Mesaj yazın'); ok = false; }
      else if (message.length < 10) { UI.setFieldError(f.message, 'Mesaj ən azı 10 simvol olmalıdır'); ok = false; }
      if (!ok) return;

      var all = Store.read(Store.KEYS.messages, []);
      if (!Array.isArray(all)) all = [];
      all.push({ id: Store.uid(), name: name, email: email, message: message, date: new Date().toISOString() });
      Store.write(Store.KEYS.messages, all);

      form.reset();
      UI.toast('Mesajınız göndərildi. Tezliklə sizinlə əlaqə saxlayacağıq', 'success');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
