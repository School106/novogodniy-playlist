/* Вкладка результатов: статистика, фильтр по классам, график, экспорт. */
(function () {
  'use strict';

  var app = window.DiscoApp;
  var Store = window.DiscoStore;
  if (!app || !Store) return;

  var state = app.state;
  var el = app.el;
  var escapeHtml = app.escapeHtml;
  var plural = app.plural;
  var toast = app.toast;
  var loading = false;

  function keyOf(vote) {
    return (vote.title + '|' + vote.artist)
      .toLowerCase().replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/g, ' ')
      .trim();
  }

  function aggregate(votes) {
    var map = {};
    votes.forEach(function (vote) {
      var key = keyOf(vote);
      if (!map[key]) {
        map[key] = {
          key: key,
          title: vote.title,
          artist: vote.artist,
          count: 0,
          classes: {},
          nsfw: false,
          adult: false,
          comments: [],
          link: ''
        };
      }
      var g = map[key];
      g.count += 1;
      g.classes[vote['class']] = true;
      if (vote.nsfw) g.nsfw = true;
      if (vote.adult) g.adult = true;
      if (vote.comment && g.comments.indexOf(vote.comment) === -1) g.comments.push(vote.comment);
      if (!g.link && vote.link) g.link = vote.link;
    });

    return Object.keys(map).map(function (k) {
      var g = map[k];
      g.classList = Object.keys(g.classes).map(Number).sort(function (a, b) { return a - b; });
      return g;
    }).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.title.localeCompare(b.title, 'ru');
    });
  }

  function filteredVotes() {
    if (state.filter === 'all') return state.votes;
    var cls = Number(state.filter);
    return state.votes.filter(function (v) { return Number(v['class']) === cls; });
  }

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch (e) {
      return 'ссылка';
    }
  }

  function trackHtml(group, rank, max) {
    var hide = group.nsfw || group.adult;
    var title = hide ? Store.censorText(group.title) : group.title;
    var artist = hide ? Store.censorText(group.artist) : group.artist;
    var width = max > 0 ? Math.max(7, Math.round(group.count / max * 100)) : 7;
    var classBadges = group.classList.map(function (c) {
      return '<span class="cls">' + c + '</span>';
    }).join('');
    var extras = '';

    if (group.link) {
      extras += '<a class="track-link" href="' + escapeHtml(group.link) + '" target="_blank" rel="noopener noreferrer" title="Открыть ссылку">' +
        escapeHtml(hostOf(group.link)) + ' ↗</a>';
    }
    if (group.comments.length) {
      var quote = hide ? Store.censorText(group.comments[0]) : group.comments[0];
      extras += '<span class="track-quote">«' + escapeHtml(quote) + '»</span>';
    }
    if (group.nsfw) {
      extras += '<span class="badge-censored" title="В заявке или тексте песни есть нецензурная лексика">есть мат</span>';
    }
    if (group.adult) {
      extras += '<span class="badge-censored badge-adult" title="В заявке или тексте песни есть слова 18+">18+</span>';
    }

    return '<li class="track" data-rank="' + rank + '">' +
      '<div class="track-rank">' + rank + '</div>' +
      '<div class="track-main">' +
        '<div class="track-top">' +
          '<div class="track-info">' +
            '<h3 class="track-title">' + escapeHtml(title) + '</h3>' +
            '<p class="track-artist">' + escapeHtml(artist) + '</p>' +
          '</div>' +
          '<div class="track-votes"><b>' + group.count + '</b><span>' + plural(group.count, 'голос', 'голоса', 'голосов') + '</span></div>' +
        '</div>' +
        '<div class="track-bar"><i style="width:' + width + '%"></i></div>' +
        '<div class="track-meta">' +
          '<div class="track-classes"><span class="track-classes-label">классы:</span>' + classBadges + '</div>' +
          (extras ? '<div class="track-extra">' + extras + '</div>' : '') +
        '</div>' +
      '</div>' +
    '</li>';
  }

  function render() {
    var votes = filteredVotes();
    var groups = aggregate(votes);
    var max = groups.length ? groups[0].count : 0;

    el.chart.innerHTML = groups.map(function (g, i) {
      return trackHtml(g, i + 1, max);
    }).join('');

    el.empty.hidden = groups.length > 0;
    el.chart.hidden = groups.length === 0;

    var classes = {};
    votes.forEach(function (v) { classes[v['class']] = true; });
    var classCount = Object.keys(classes).length;
    var top = groups[0];

    el.statTotal.textContent = String(votes.length);
    el.statTracks.textContent = String(groups.length);
    el.statClasses.textContent = String(classCount);
    var topTitle = top && (top.nsfw || top.adult) ? Store.censorText(top.title) : (top ? top.title : '');
    el.statTop.textContent = top ? topTitle : '—';
    el.statTop.title = top ? topTitle + ' — ' + top.artist : '';

    var where = state.filter === 'all' ? 'Все классы' : state.filter + ' класс';
    var source = state.source === 'api' ? '' : ' · данные в этом браузере';
    el.resultsSub.textContent = where + ' · ' + votes.length + ' ' +
      plural(votes.length, 'заявка', 'заявки', 'заявок') +
      ' · обновлено в ' + app.timeLabel(new Date()) + source;
  }

  function load(withSpinner) {
    if (loading) return Promise.resolve();
    loading = true;
    if (withSpinner) el.refresh.classList.add('is-spinning');
    return Store.getVotes().then(function (data) {
      state.votes = data.votes;
      state.source = data.source;
      app.updateCount();
      render();
    }).catch(function () {
      toast('Не удалось обновить результаты');
      render();
    }).then(function () {
      loading = false;
      el.refresh.classList.remove('is-spinning');
    });
  }

  /* фильтры */
  Array.prototype.forEach.call(el.filters.querySelectorAll('.chip'), function (chip) {
    chip.setAttribute('aria-pressed', String(chip.classList.contains('is-active')));
    chip.addEventListener('click', function () {
      state.filter = chip.getAttribute('data-filter');
      Array.prototype.forEach.call(el.filters.querySelectorAll('.chip'), function (c) {
        var active = c === chip;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-pressed', String(active));
      });
      render();
    });
  });

  el.refresh.addEventListener('click', function () { load(true); });
  document.getElementById('empty-cta').addEventListener('click', function () { app.activateTab('apply'); });

  window.DiscoResults = { render: render, load: load };
})();
