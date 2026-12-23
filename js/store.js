/* Хранилище заявок: localStorage или Google Apps Script (если задан apiUrl).
   Плюс проверка нецензурной лексики и цензурирование для показа. */
(function () {
  'use strict';

  var CFG = window.DISCO_CONFIG || {};
  var KEY = CFG.storageKey || 'ny-school-disco-votes-v1';
  var VOTER_KEY = KEY + '-voter';
  var VOTED_KEY = KEY + '-voted';
  var VOTER_COOKIE = 'ny_school_disco_voter';
  var VOTED_COOKIE = 'ny_school_disco_voted';
  var VALID_CLASSES = [5, 6, 7, 8, 9, 10, 11];
  var DUPLICATE_MESSAGE = 'С этого устройства заявка уже отправлена. Одна заявка с устройства — повторно отправить песню нельзя. Если нужно что-то изменить, обратись к организаторам.';

  /* ——— нецензурная лексика ——— */
  var RU_PATTERNS = [
    /ху[йяеи]/,
    /хуйн/,
    /хуяк|хуяч|хуел|хуеп|хуес|хуев/,
    /пизд/,
    /^бля(?!х)/,
    /(?:^|за|на|у|про|подъ|разъ|въ|вы|пере|отъ|недо|по|осто|при|до|ис|объ)еб(?:а|е|и|у|ы|я|л|н|т|о|уч|ош|ств|изд|ля|ли)/,
    /^(?:сук[аиуеой]|сучк|мудак|мудач|мудоз|гандон|гондон|пидор|пидар|педик|пидр|залуп|дроч|манда|шлюх|шлюш|мраз|тварь|сволоч|ублюд|долбо|херн|херов|херас)/,
    /долбое?б|долбае?б/
  ];
  var EN_PATTERN = /^(?:fuck|shit|bitch|cunt|asshole|dick|pussy|whore|slut)/;
  var EN_EXACT = /^(?:fags?|faggots?|nigg(?:er|a)s?|niggaz|nigglet)s?$/;

  /* ——— слова 18+ и связанные с ними (те же правила, что в apps-script/Code.gs) ——— */
  var ADULT_RU_PATTERNS = [
    /^секс(?:$|[ауеыо]|ом|ов|ам|ами|ах|и$)/,
    /^сексуальн|^сексуал|^секси$/,
    /^порн/,
    /^эрот/,
    /^интим(?:$|н|а|у|ом|е|ы|ов|ам|ах)/,
    /^извращ|^изврат/,
    /^оргазм/,
    /^орги(?:я|и|ю|ей|й|ям|ями|ях)?$/,
    /^мастурб/,
    /^минет/,
    /^кунн?илингус/,
    /^анальн|^анал$/,
    /^вагин/,
    /^пенис(?:$|[ауеы]|ом|ов|ам|ами|ах)/,
    /^фаллос|^фаллич/,
    /^генитал/,
    /^клитор/,
    /^сиськ|^сисек|^сисеч|^сисяст|^сисечк/,
    /^титьк|^тит[яи]|^титек$/,
    /^писю(?:н|льк|л|$)/,
    /^стриптиз/,
    /^проститут|^проституц/,
    /^бордел/,
    /^разврат/,
    /^совращ/,
    /^растлен/,
    /^педофил|^педо$/,
    /^изнасил/,
    /^инцест/,
    /^зоофил|^некрофил/,
    /^нимфоман/,
    /^аборт/,
    /^контрацептив|^презерватив|^противозачаточн/,
    /^сперм/,
    /^эякуляц|^семяизверж/,
    /^онанизм|^онанист/,
    /^анус(?:$|[ауеы]|ом|ов|ам|ами|ах)/,
    /^фелляц|^феллац/,
    /^бдсм|^бондаж/,
    /^вуайер|^эксгибиц/,
    /^свингер/,
    /^обнажен/,
    /^петтинг/,
    /^трах(?:а(?:ть|л|ла|ли|ю|ет|ют|й|ться|юсь|ется|ются|лся|лась|лись|льщ|ний|я|в)|ну(?:ть|л|ла|ли|ться|лась|лись|лся|в))/
  ];
  var ADULT_EN_PATTERN = /^(?:sex(?:$|y|ier|iest|iness|ual|ing|ting|tape|toy|symbol|appeal|drive|life|offender|crime|addict|work|shop|doll|ism|ist|tortion|tort)|porn|naked|nude$|nudes$|nudity$|nudist|nsfw$|xxx$|erotic|erotica$|orgasm|masturbat|(?:blow|hand|foot|rim)job|boobs?$|boobies$|tits?$|tit(?:ty|ties)$|booty$|penis(?:es)?$|vagina|vulva|clitor|testicl|genital|sperm|semen$|cum(?:s|ming|shot)$|horny$|condom|prostitut|brothel|rap(?:e[ds]?|ing|ist|ists)$|incest|(?:pe|pae)dophil|bestiality$|zoophil|necrophil|abortion|contraceptiv|onlyfans$|hentai$|dildo|vibrator|strip(?:tease|per|pers)$|org(?:y|ies|ie)$|kinky$|fetish|bdsm$|milf$|threesome$|gangbang|creampie$|sext$|fap(?:s|ping|ped)?$|pedo$)/;

  function normalizeText(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е');
  }

  function isMatWord(word) {
    return EN_PATTERN.test(word) || EN_EXACT.test(word) || RU_PATTERNS.some(function (p) { return p.test(word); });
  }

  function isAdultWord(word) {
    return ADULT_EN_PATTERN.test(word) || ADULT_RU_PATTERNS.some(function (p) { return p.test(word); });
  }

  function scanWords(text, check) {
    if (!text) return false;
    var re = /[A-Za-zА-Яа-яЁё0-9]+/g;
    var m;
    while ((m = re.exec(String(text)))) {
      if (check(normalizeText(m[0]))) return true;
    }
    return false;
  }

  function hasProfanity(text) {
    return scanWords(text, isMatWord);
  }

  function hasAdult(text) {
    return scanWords(text, isAdultWord);
  }

  /* Слова, которые нужно цензурировать (мат и 18+): сохраняем исходные границы слов. */
  function badWordSpans(text) {
    var spans = [];
    if (!text) return spans;
    var re = /[A-Za-zА-Яа-яЁё0-9]+/g;
    var m;
    while ((m = re.exec(String(text)))) {
      var word = normalizeText(m[0]);
      if (isMatWord(word) || isAdultWord(word)) spans.push({ start: m.index, end: m.index + m[0].length });
    }
    return spans;
  }

  /* Заменяет нецензурные слова и слова 18+ на «П*****»: первая буква остаётся. */
  function censorText(text) {
    var spans = badWordSpans(text);
    if (!spans.length) return String(text || '');
    var out = '';
    var pos = 0;
    spans.forEach(function (s) {
      out += text.slice(pos, s.start) + text[s.start] + '*'.repeat(Math.max(1, s.end - s.start - 1));
      pos = s.end;
    });
    return out + text.slice(pos);
  }

  function cleanLine(value, max) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  /* Ссылка: добавляем https://, если схема не указана. Пустая строка допустима. */
  function normalizeLink(value) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    if (raw.length > 300) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = 'https://' + raw;
    try {
      var url = new URL(raw);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.href;
    } catch (e) {
      return null;
    }
  }

  function isValidClass(value) {
    return VALID_CLASSES.indexOf(Number(value)) !== -1;
  }

  function isVote(v) {
    return v && typeof v === 'object' && isValidClass(v['class']) &&
      typeof v.title === 'string' && typeof v.artist === 'string';
  }

  /* ——— «одна заявка с устройства»: ID устройства + отметка о голосе ——— */
  function cookieGet(name) {
    try {
      var parts = ('; ' + document.cookie).split('; ' + name + '=');
      if (parts.length === 2) return decodeURIComponent(parts[1].split(';')[0]);
    } catch (e) {}
    return '';
  }

  function cookieSet(name, value, days) {
    try {
      var expires = new Date(Date.now() + days * 86400000).toUTCString();
      document.cookie = name + '=' + encodeURIComponent(value) + '; expires=' + expires + '; path=/; SameSite=Lax' +
        (window.location && window.location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) {}
  }

  function storeGet(name) {
    try { return localStorage.getItem(name) || ''; } catch (e) { return ''; }
  }

  function storeSet(name, value) {
    try { localStorage.setItem(name, value); } catch (e) {}
  }

  function makeVoterId() {
    var bytes = [];
    try {
      var arr = new Uint8Array(12);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
      else for (var i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
      for (var j = 0; j < arr.length; j++) bytes.push((arr[j] < 16 ? '0' : '') + arr[j].toString(16));
    } catch (e) {
      for (var k = 0; k < 12; k++) bytes.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0'));
    }
    return 'd_' + Date.now().toString(36) + '_' + bytes.join('');
  }

  function getVoterId() {
    var id = storeGet(VOTER_KEY) || cookieGet(VOTER_COOKIE);
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) id = makeVoterId();
    storeSet(VOTER_KEY, id);
    cookieSet(VOTER_COOKIE, id, 365);
    return id;
  }

  function hasVoted() {
    return storeGet(VOTED_KEY) === '1' || cookieGet(VOTED_COOKIE) === '1';
  }

  function markVoted() {
    storeSet(VOTED_KEY, '1');
    cookieSet(VOTED_COOKIE, '1', 365);
  }

  /* ——— localStorage ——— */
  function loadLocal() {
    try {
      var raw = localStorage.getItem(KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(isVote) : [];
    } catch (e) {
      return [];
    }
  }

  function saveLocal(votes) {
    try {
      localStorage.setItem(KEY, JSON.stringify(votes));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ——— Apps Script API ——— */
  function apiUrl() {
    return CFG.apiUrl && /^https?:\/\//i.test(CFG.apiUrl) ? CFG.apiUrl : '';
  }

  function parseList(data) {
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.votes) ? data.votes : []);
    return list.filter(isVote);
  }

  function getVotes() {
    var url = apiUrl();
    if (!url) return Promise.resolve({ votes: loadLocal(), source: 'local' });
    return fetch(url + (url.indexOf('?') === -1 ? '?action=list' : '&action=list'), { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) { return { votes: parseList(data), source: 'api' }; });
  }

  /* ——— создание и сохранение заявки ——— */
  function makeVote(input, cls) {
    var title = cleanLine(input.title, 90);
    var artist = cleanLine(input.artist, 70);
    var comment = cleanLine(input.comment, 180);
    var link = normalizeLink(input.link);
    var profane = hasProfanity(title) || hasProfanity(artist) || hasProfanity(comment);
    var adult = hasAdult(title) || hasAdult(artist) || hasAdult(comment);
    return {
      id: 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      'class': cls,
      title: title,
      artist: artist,
      link: link,
      comment: comment,
      nsfw: profane,
      adult: adult,
      voterId: getVoterId(),
      createdAt: new Date().toISOString()
    };
  }

  /* Голосование открыто только при явном votingOpen: true в config.js. */
  function isVotingOpen() {
    return Boolean(CFG && CFG.votingOpen === true);
  }

  /* Возвращает {ok:true, vote} или {ok:false, code, message}. */
  function addVote(input) {
    if (!isVotingOpen()) {
      return Promise.resolve({
        ok: false,
        code: 'CLOSED',
        message: 'Голосование завершено. Сейчас можно только смотреть результаты.'
      });
    }
    if (hasVoted()) {
      return Promise.resolve({ ok: false, code: 'DUPLICATE', message: DUPLICATE_MESSAGE });
    }
    var cls = Number(input && input['class']);
    if (!isValidClass(cls)) {
      return Promise.resolve({ ok: false, code: 'CLASS', message: 'Сначала выбери класс.' });
    }
    var title = cleanLine(input.title, 90);
    var artist = cleanLine(input.artist, 70);
    if (title.length < 2) return Promise.resolve({ ok: false, code: 'TITLE', message: 'Напиши название песни — хотя бы пару символов.' });
    if (artist.length < 2) return Promise.resolve({ ok: false, code: 'ARTIST', message: 'Напиши исполнителя песни.' });
    if (normalizeLink(input.link) === null) {
      return Promise.resolve({ ok: false, code: 'LINK', message: 'Ссылка выглядит некорректно. Нужна ссылка вида https://… или оставь поле пустым.' });
    }
    var vote = makeVote(input, cls);

    if (vote.adult) {
      return Promise.resolve({
        ok: false,
        code: 'ADULT',
        message: 'В названии, исполнителе или комментарии есть слова 18+. Такие заявки не принимаются — выбери песню без содержания 18+.'
      });
    }

    if (vote.nsfw && cls <= 8) {
      return Promise.resolve({
        ok: false,
        code: 'PROFANITY',
        message: 'В названии, исполнителе или комментарии есть нецензурное слово. Для 5–8 классов такие заявки не принимаются — выбери песню без мата и грубостей.'
      });
    }

    var url = apiUrl();
    if (url) {
      return fetch(url, {
        method: 'POST',
        // text/plain обходит CORS preflight у Google Apps Script
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'add', vote: vote })
      })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json().catch(function () { return {}; });
        })
        .then(function (data) {
          if (data && data.ok === false) {
            if (data.code === 'DUPLICATE') markVoted();
            return { ok: false, code: data.code || 'API', message: data.error || 'Сервер отклонил заявку. Попробуй ещё раз.' };
          }
          markVoted();
          return { ok: true, vote: vote };
        })
        .catch(function () {
          return { ok: false, code: 'NETWORK', message: 'Не получилось связаться с сервером. Проверь интернет и попробуй ещё раз.' };
        });
    }

    var votes = loadLocal();
    votes.push(vote);
    if (!saveLocal(votes)) {
      return Promise.resolve({ ok: false, code: 'STORAGE', message: 'Браузер не дал сохранить заявку (возможно, включён приватный режим). Попробуй другой браузер.' });
    }
    markVoted();
    return Promise.resolve({ ok: true, vote: vote });
  }

  window.DiscoStore = {
    config: CFG,
    VALID_CLASSES: VALID_CLASSES,
    hasProfanity: hasProfanity,
    hasAdult: hasAdult,
    censorText: censorText,
    hasVoted: hasVoted,
    isVotingOpen: isVotingOpen,
    getVotes: getVotes,
    addVote: addVote
  };
})();
