/* auth.js: qeydiyyat, giriş, çıxış və səhifə qoruması. */
(function (global) {
  'use strict';

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  var Auth = {
    isEmail: function (v) { return EMAIL_RE.test(String(v || '').trim()); },

    current: function () { return Store.getCurrentUser(); },

    register: function (data) {
      var users = Store.getUsers();
      var email = String(data.email).trim().toLowerCase();
      if (users.some(function (u) { return String(u.email).toLowerCase() === email; })) {
        return { ok: false, field: 'email', message: 'Bu email ilə artıq qeydiyyatdan keçilib' };
      }
      users.push({
        id: Store.uid(),
        username: String(data.username).trim(),
        email: email,
        password: data.password,
        role: 'user'
      });
      Store.saveUsers(users);
      return { ok: true };
    },

    login: function (email, password) {
      email = String(email).trim().toLowerCase();
      var user = Store.getUsers().find(function (u) { return String(u.email).toLowerCase() === email; });
      if (!user) return { ok: false, message: 'Bu email ilə istifadəçi tapılmadı' };
      if (user.password !== password) return { ok: false, message: 'Şifrə yanlışdır' };
      Store.write(Store.KEYS.currentUser, {
        id: user.id, username: user.username, email: user.email, role: user.role
      });
      return { ok: true };
    },

    logout: function () {
      localStorage.removeItem(Store.KEYS.currentUser);
    },

    isAdmin: function () {
      var u = Store.getCurrentUser();
      return !!u && u.role === 'admin';
    }
  };

  global.Auth = Auth;

  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /* ---------- register.html ---------- */
  onReady(function () {
    var form = document.getElementById('register-form');
    if (form) {
      if (Auth.current()) { location.replace('index.html'); return; }
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        UI.clearErrors(form);
        var f = form.elements;
        var ok = true;

        var username = f.username.value.trim();
        var email = f.email.value.trim();
        var pass = f.password.value;
        var pass2 = f.confirm.value;

        if (!username) { UI.setFieldError(f.username, 'İstifadəçi adı boş ola bilməz'); ok = false; }
        else if (username.length < 3) { UI.setFieldError(f.username, 'Ən azı 3 simvol olmalıdır'); ok = false; }
        if (!email) { UI.setFieldError(f.email, 'Email boş ola bilməz'); ok = false; }
        else if (!Auth.isEmail(email)) { UI.setFieldError(f.email, 'Email formatı yanlışdır'); ok = false; }
        if (!pass) { UI.setFieldError(f.password, 'Şifrə boş ola bilməz'); ok = false; }
        else if (pass.length < 6) { UI.setFieldError(f.password, 'Şifrə minimum 6 simvol olmalıdır'); ok = false; }
        if (!pass2) { UI.setFieldError(f.confirm, 'Şifrəni təkrar daxil edin'); ok = false; }
        else if (pass !== pass2) { UI.setFieldError(f.confirm, 'Şifrələr eyni deyil'); ok = false; }
        if (!ok) return;

        var res = Auth.register({ username: username, email: email, password: pass });
        if (!res.ok) {
          UI.setFieldError(f[res.field], res.message);
          UI.formAlert(form, res.message);
          return;
        }
        UI.toast('Qeydiyyat uğurludur! İndi daxil ola bilərsiniz', 'success');
        setTimeout(function () { location.href = 'login.html'; }, 900);
      });
    }

    /* ---------- login.html ---------- */
    var loginForm = document.getElementById('login-form');
    if (loginForm) {
      if (Auth.current()) { location.replace('index.html'); return; }
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        UI.clearErrors(loginForm);
        var f = loginForm.elements;
        var email = f.email.value.trim();
        var pass = f.password.value;
        var ok = true;
        if (!email) { UI.setFieldError(f.email, 'Email daxil edin'); ok = false; }
        else if (!Auth.isEmail(email)) { UI.setFieldError(f.email, 'Email formatı yanlışdır'); ok = false; }
        if (!pass) { UI.setFieldError(f.password, 'Şifrə daxil edin'); ok = false; }
        if (!ok) return;

        var res = Auth.login(email, pass);
        if (!res.ok) {
          UI.formAlert(loginForm, res.message);
          return;
        }
        location.href = 'index.html';
      });
    }
  });
})(window);
