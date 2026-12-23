/* Интерфейс: только просмотр результатов и снег. Голосование завершено. */
(function () {
  'use strict';

  var Store = window.DiscoStore;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    votes: [],
    filter: 'all',
    source: 'local',
    loading: false
  };

  var el = {
    resultsSub: $('#results-sub'),
    statTotal: $('#stat-total'),
    statTracks: $('#stat-tracks'),
    statClasses: $('#stat-classes'),
    statTop: $('#stat-top'),
    filters: $('#filters'),
    chart: $('#chart'),
    empty: $('#empty'),
    refresh: $('#refresh-btn'),
    toast: $('#toast')
  };

  /* ——— утилиты ——— */
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var toastTimer = 0;
  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-visible'); }, 3200);
  }

  function plural(n, one, few, many) {
    var n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return few;
    return many;
  }

  function timeLabel(date) {
    try {
      return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  /* ——— снег ——— */
  (function snow() {
    var canvas = $('#snow');
    if (!canvas || !canvas.getContext) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var ctx = canvas.getContext('2d');
    var flakes = [];
    var w = 0, h = 0, dpr = 1;
    var raf = 0;
    var running = true;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.round(Math.min(110, Math.max(36, (w * h) / 18000)));
      flakes = [];
      for (var i = 0; i < count; i++) {
        flakes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: Math.random() * 1.7 + 0.5,
          vy: Math.random() * 0.35 + 0.18,
          vx: Math.random() * 0.24 - 0.12,
          a: Math.random() * 0.45 + 0.18,
          p: Math.random() * Math.PI * 2
        });
      }
    }

    function tick() {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.p += 0.01;
        f.x += f.vx + Math.sin(f.p) * 0.18;
        f.y += f.vy;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        if (f.x > w + 4) f.x = -4;
        if (f.x < -4) f.x = w + 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(226,240,255,' + f.a + ')';
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    }

    resize();
    tick();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      running = !document.hidden;
      if (running) tick(); else cancelAnimationFrame(raf);
    });
  })();

  /* Экспорт для results.js. */
  window.DiscoApp = {
    state: state,
    el: el,
    escapeHtml: escapeHtml,
    toast: toast,
    plural: plural,
    timeLabel: timeLabel,
    updateCount: function () {}
  };

  /* ——— инициализация ——— */
  if (Store && Store.config && Store.config.phone) {
    $$('a[href^="tel:"]').forEach(function (link) {
      link.textContent = Store.config.phone;
      if (Store.config.phoneHref) link.href = Store.config.phoneHref;
    });
  }
})();
