(function () {
  'use strict';

  var links = Array.prototype.slice.call(document.querySelectorAll('.rail__nav a'));
  var sections = links.map(function (link) {
    return { link: link, el: document.querySelector(link.hash) };
  }).filter(function (item) { return item.el; });
  var frame = 0;

  function update() {
    frame = 0;
    if (!sections.length) return;

    var marker = Math.min(window.innerHeight * 0.32, 220);
    var current = sections[0].el;

    for (var i = 0; i < sections.length; i += 1) {
      if (sections[i].el.getBoundingClientRect().top <= marker) current = sections[i].el;
    }

    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      current = sections[sections.length - 1].el;
    }

    sections.forEach(function (item) {
      if (item.el === current) item.link.setAttribute('aria-current', 'location');
      else item.link.removeAttribute('aria-current');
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

  var year = document.querySelector('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
})();
