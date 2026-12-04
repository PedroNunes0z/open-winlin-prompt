(function () {
  'use strict';

  var root = document.documentElement;
  var key = 'open-winlin-prompt.site-theme';
  var button = document.querySelector('[data-theme-toggle]');
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function stored() {
    try {
      var value = localStorage.getItem(key);
      return value === 'dark' || value === 'light' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function current() {
    return root.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function sync() {
    if (!button) return;
    var dark = current() === 'dark';
    button.setAttribute('aria-label', dark ? 'Ativar tema claro' : 'Ativar tema escuro');
    button.title = dark ? 'Usar tema claro' : 'Usar tema escuro';
  }

  function apply(theme, persist) {
    root.dataset.theme = theme;
    if (persist) {
      try { localStorage.setItem(key, theme); } catch (error) { /* modo privado */ }
    }
    sync();
  }

  sync();

  if (button) {
    button.addEventListener('click', function () {
      apply(current() === 'dark' ? 'light' : 'dark', true);
    });
  }

  if (media) {
    var follow = function (event) {
      if (!stored()) apply(event.matches ? 'dark' : 'light', false);
    };
    if (media.addEventListener) media.addEventListener('change', follow);
  }

  var year = document.querySelector('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
})();
