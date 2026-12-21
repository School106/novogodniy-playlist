/* Интерфейс: вкладки, выбор класса, правила, форма, снег. */
(function () {
  'use strict';

  var Store = window.DiscoStore;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    selectedClass: 0,
    votes: [],
    filter: 'all',
    source: 'local',
    loading: false
  };

  var el = {
    tabs: $$('.tab'),
    panels: { apply: $('#panel-apply'), results: $('#panel-results') },
    tabCount: $('#tab-count'),
    baubles: $$('.bauble'),
    rules: $('#rules'),
    rulesTitle: $('#rules-title'),
    rulesText: $('#rules-text'),
    rulesList: $('#rules-list'),
    form: $('#song-form'),
    applyGrid: $('.apply-grid'),
    success: $('#success'),
    successEyebrow: $('#success-eyebrow'),
    successTitle: $('#success-title'),
    successText: $('#success-text'),
    title: $('#song-title'),
    artist: $('#song-artist'),
    link: $('#song-link'),
    comment: $('#song-comment'),
    error: $('#form-error'),
    submit: $('#submit-btn'),
    toResults: $('#to-results-btn'),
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

  function setError(message) {
    if (!message) {
      el.error.hidden = true;
      el.error.textContent = '';
      return;
    }
    el.error.textContent = message;
    el.error.hidden = false;
  }

  /* ——— вкладки ——— */
  function activateTab(name) {
    var isApply = name === 'apply';
    el.tabs.forEach(function (tab) {
      var active = tab.id === (isApply ? 'tab-apply' : 'tab-results');
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    el.panels.apply.classList.toggle('is-active', isApply);
    el.panels.apply.hidden = !isApply;
    el.panels.results.hidden = isApply;
    if (!isApply && window.DiscoResults) window.DiscoResults.load();
    var top = document.querySelector('.tabs');
    if (top && window.scrollY > top.offsetTop) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  el.tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () {
      activateTab(tab.id === 'tab-apply' ? 'apply' : 'results');
    });
    tab.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var next = el.tabs[(index + (e.key === 'ArrowRight' ? 1 : el.tabs.length - 1)) % el.tabs.length];
      next.focus();
      next.click();
    });
  });

  /* ——— выбор класса и правила ——— */
  var RULES = {
    junior: {
      title: 'Правила для 5–8 классов',
      text: 'Выбирай песню, которую не стыдно включить в школе. Перед отправкой прочитай текст — так ты поможешь нам сделать дискотеку для всех.',
      items: [
        'Без мата и грубых слов',
        'Без слов 18+ и нецензурных выражений',
        'Без обидных шуток и оскорблений',
        'Сомневаешься — выбери другую песню'
      ]
    },
    senior: {
      title: 'Для 9–11 классов',
      text: 'Мы проверяем каждый трек перед дискотекой. Если в тексте песни есть мат, слова зацензурим в результатах (заменим на ***) или включим чистую версию. Заявки со словами 18+ не принимаются.',
      items: [
        'Заявку с матом примем, но отметим',
        'В результатах мат заменяется на ***',
        'Слова 18+ в заявке и тексте песни не пропускаем',
        'Текст песни проверим автоматически'
      ]
    }
  };

  function showRules(cls) {
    var tier = cls <= 8 ? 'junior' : 'senior';
    var data = RULES[tier];
    el.rules.setAttribute('data-tier', tier);
    el.rulesTitle.textContent = data.title;
    el.rulesText.textContent = data.text;
    el.rulesList.innerHTML = '';
    data.items.forEach(function (item) {
      var li = document.createElement('li');
      li.textContent = item;
      el.rulesList.appendChild(li);
    });
    el.rules.hidden = false;
  }

  function selectClass(cls) {
    state.selectedClass = cls;
    el.baubles.forEach(function (b) {
      var active = Number(b.getAttribute('data-class')) === cls;
      b.setAttribute('aria-checked', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    showRules(cls);
    setError('');
    updateSubmit();
  }

  el.baubles.forEach(function (bauble, index) {
    bauble.tabIndex = -1;
    bauble.addEventListener('click', function () {
      selectClass(Number(bauble.getAttribute('data-class')));
    });
    bauble.addEventListener('keydown', function (e) {
      var dir = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') dir = 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') dir = -1;
      if (!dir) return;
      e.preventDefault();
      var next = el.baubles[(index + dir + el.baubles.length) % el.baubles.length];
      next.focus();
      selectClass(Number(next.getAttribute('data-class')));
    });
  });
  el.baubles[0].tabIndex = 0;

  /* ——— форма ——— */
  /* Кнопка заблокирована только пока идёт отправка. Если что-то не заполнено,
     нажатие показывает понятную ошибку и фокусирует нужное поле. */
  function updateSubmit() {
    el.submit.disabled = Boolean(state.loading);
  }

  [el.title, el.artist].forEach(function (input) {
    input.addEventListener('input', function () {
      input.removeAttribute('aria-invalid');
      if (!el.error.hidden) setError('');
      updateSubmit();
    });
  });
  [el.link, el.comment].forEach(function (input) {
    input.addEventListener('input', function () {
      input.removeAttribute('aria-invalid');
      if (!el.error.hidden) setError('');
    });
  });

  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.loading) return;
    if (Store.hasVoted()) {
      showAlreadyVoted(true);
      return;
    }
    setError('');

    if (!state.selectedClass) {
      setError('Сначала выбери класс — от 5 до 11.');
      el.baubles[0].focus();
      return;
    }
    if (el.title.value.trim().length < 2) {
      setError('Напиши название песни.');
      el.title.setAttribute('aria-invalid', 'true');
      el.title.focus();
      return;
    }
    if (el.artist.value.trim().length < 2) {
      setError('Напиши исполнителя песни.');
      el.artist.setAttribute('aria-invalid', 'true');
      el.artist.focus();
      return;
    }

    state.loading = true;
    el.submit.disabled = true;
    el.submit.querySelector('span').textContent = 'Отправляем…';

    Store.addVote({
      'class': state.selectedClass,
      title: el.title.value,
      artist: el.artist.value,
      link: el.link.value,
      comment: el.comment.value
    }).then(function (result) {
      state.loading = false;
      el.submit.querySelector('span').textContent = 'Отправить в плейлист';
      updateSubmit();

      if (!result.ok) {
        if (result.code === 'DUPLICATE') {
          showAlreadyVoted(true);
          toast('С этого устройства заявка уже отправлена');
          return;
        }
        setError(result.message || 'Не получилось отправить заявку. Попробуй ещё раз.');
        if (result.code === 'TITLE') el.title.setAttribute('aria-invalid', 'true');
        if (result.code === 'ARTIST') el.artist.setAttribute('aria-invalid', 'true');
        if (result.code === 'LINK') el.link.setAttribute('aria-invalid', 'true');
        if (result.code === 'PROFANITY' || result.code === 'ADULT') {
          el.title.setAttribute('aria-invalid', 'true');
          el.comment.setAttribute('aria-invalid', 'true');
        }
        return;
      }

      var vote = result.vote;
      el.successEyebrow.innerHTML = '<span></span>заявка принята';
      el.successTitle.textContent = vote.nsfw ? 'Принято! Учтём цензуру.' : 'Спасибо! Трек в списке.';
      el.successText.textContent = vote.nsfw
        ? 'В заявке есть нецензурные слова, поэтому в результатах мы заменим их на ***.'
        : 'Он уже появился в результатах. Посмотри, что выбирают другие классы.';

      el.applyGrid.hidden = true;
      el.success.hidden = false;
      el.success.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Заявка сохранена');

      Store.getVotes().then(function (data) {
        state.votes = data.votes;
        state.source = data.source;
        updateCount();
        if (window.DiscoResults) window.DiscoResults.render();
      }).catch(function () {});
    });
  });

  /* Одна заявка с устройства: после отправки форма больше не показывается. */
  function showAlreadyVoted(scroll) {
    el.applyGrid.hidden = true;
    el.success.hidden = false;
    el.successEyebrow.innerHTML = '<span></span>заявка уже отправлена';
    el.successTitle.textContent = 'С этого устройства заявка уже есть.';
    el.successText.textContent = 'Одна заявка с устройства — повторно предложить песню не получится. Посмотри, что уже выбрали другие классы.';
    if (scroll) el.success.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  el.toResults.addEventListener('click', function () {
    activateTab('results');
  });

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

  /* Экспорт для второй части файла (результаты). */
  window.DiscoApp = {
    state: state,
    el: el,
    escapeHtml: escapeHtml,
    toast: toast,
    plural: plural,
    timeLabel: timeLabel,
    activateTab: activateTab,
    updateCount: updateCount
  };

  function updateCount() {
    var n = state.votes.length;
    el.tabCount.textContent = n > 99 ? '99+' : String(n);
    el.tabCount.hidden = n === 0;
  }

  /* ——— инициализация ——— */
  if (Store.config && Store.config.phone) {
    $$('a[href^="tel:"]').forEach(function (link) {
      link.textContent = Store.config.phone;
      if (Store.config.phoneHref) link.href = Store.config.phoneHref;
    });
  }
  updateSubmit();
  if (Store.hasVoted()) showAlreadyVoted(false);
  Store.getVotes().then(function (data) {
    state.votes = data.votes;
    state.source = data.source;
    updateCount();
  }).catch(function () {
    toast('Не удалось загрузить заявки');
  });
})();
