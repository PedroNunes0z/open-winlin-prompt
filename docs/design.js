(function () {
  'use strict';

  var links = Array.prototype.slice.call(document.querySelectorAll('.rail__nav a, .hero__nav a'));
  var sections = [];
  var frame = 0;

  links.forEach(function (link) {
    var el = document.querySelector(link.hash);
    if (el && sections.indexOf(el) === -1) sections.push(el);
  });

  function update() {
    frame = 0;
    if (!sections.length) return;

    var marker = Math.min(window.innerHeight * 0.32, 220);
    var current = sections[0];

    for (var i = 0; i < sections.length; i += 1) {
      if (sections[i].getBoundingClientRect().top <= marker) current = sections[i];
    }

    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      current = sections[sections.length - 1];
    }

    links.forEach(function (link) {
      if (link.hash === '#' + current.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function request() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }

  if (sections.length) {
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  }

  var tablist = document.querySelector('[role="tablist"][aria-label="Telas do aplicativo"]');
  if (tablist) {
    var tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (tab) {
      return document.getElementById(tab.getAttribute('aria-controls'));
    });

    function selectTab(selected, focus) {
      tabs.forEach(function (tab, index) {
        var active = tab === selected;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        if (panels[index]) panels[index].hidden = !active;
      });
      if (focus) selected.focus();
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () { selectTab(tab, false); });
      tab.addEventListener('keydown', function (event) {
        var next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault();
        selectTab(tabs[next], true);
      });
    });

    selectTab(tabs[0], false);
  }

  var year = document.querySelector('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
})();
