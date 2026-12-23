/**
 * Новогодний плейлист — приём заявок в Google Таблицу и автопроверка мата.
 *
 * Как подключить (подробнее — в README.md рядом с сайтом):
 * 1. Создай Google Таблицу (пустую).
 * 2. Расширения → Apps Script. Удали код-заглушку и вставь этот файл целиком.
 * 3. Сохрани (Ctrl+S), нажми «Развернуть» → «Новое развёртывание».
 *    Тип — «Веб-приложение», запускать от имени «Я», доступ — «Все».
 * 4. Скопируй URL вида https://script.google.com/macros/s/…/exec
 *    и вставь его в js/config.js → apiUrl.
 *
 * Лист «Заявки» и шапка таблицы создаются автоматически при первой заявке.
 * Автопроверка заполняет две колонки:
 *   G «Нецензурная лексика» — мат в полях заявки или в тексте песни;
 *   J «18+» — слова 18+ и связанные с ними в полях или в тексте песни.
 * Значения в обеих колонках:
 *   «да»           — запрещённые слова есть в полях заявки или в тексте песни;
 *   «нет»          — текст песни найден (LRCLIB) и таких слов нет;
 *   «не проверено» — текст песни не найден или сервис был недоступен.
 * Слова 18+ в полях заявки или в тексте песни — заявка не принимается (все классы).
 * Мат в полях: 5–8 — не принимается, 9–11 — принимается с пометкой «да» (в тексте песни — только пометка).
 * Для уже существующих строк: меню «🎄 Плейлист» → «Проверить тексты песен».
 *
 * Колонка I «ID устройства»: с одного устройства принимается только одна заявка.
 * Старые строки без ID устройства не трогаются и остаются в результатах.
 *
 * Голосование завершено: VOTING_OPEN = false. Сервер отклоняет новые заявки
 * с кодом CLOSED, но по-прежнему отдаёт список заявок (doGet) и пересчитывает старые строки.
 */

var SHEET_NAME = 'Заявки';
var MAX_TITLE = 90;
var MAX_ARTIST = 70;
var MAX_COMMENT = 180;
var MAX_LINK = 300;
var VALID_CLASSES = [5, 6, 7, 8, 9, 10, 11];
/* Голосование завершено. Чтобы снова принимать заявки, поставь true
   (и votingOpen: true в js/config.js), затем сохрани и создай новую версию развёртывания. */
var VOTING_OPEN = false;

var LRCLIB_SEARCH_URL = 'https://lrclib.net/api/search?';
var LYRICS_CACHE_VERSION = 'v2';
var LRCLIB_DELAY_MS = 1350;
var RECHECK_BUDGET_MS = 240000;
var RECHECK_CURSOR_KEY = 'recheck_next_row_v2';
var RECHECK_TOTALS_KEY = 'recheck_totals_v2';

/* ——— нецензурная лексика (те же правила, что в js/store.js) ——— */
var RU_PATTERNS_ = [
  /ху[йяеи]/,
  /хуйн/,
  /хуяк|хуяч|хуел|хуеп|хуес|хуев/,
  /пизд/,
  /^бля(?!х)/,
  /(?:^|за|на|у|про|подъ|разъ|въ|вы|пере|отъ|недо|по|осто|при|до|ис|объ)еб(?:а|е|и|у|ы|я|л|н|т|о|уч|ош|ств|изд|ля|ли)/,
  /^(?:сук[аиуеой]|сучк|мудак|мудач|мудоз|гандон|гондон|пидор|пидар|педик|пидр|залуп|дроч|манда|шлюх|шлюш|мраз|тварь|сволоч|ублюд|долбо|херн|херов|херас)/,
  /долбое?б|долбае?б/
];
var EN_PATTERN_ = /^(?:fuck|shit|bitch|cunt|asshole|dick|pussy|whore|slut)/;
var EN_EXACT_ = /^(?:fags?|faggots?|nigg(?:er|a)s?|niggaz|nigglet)s?$/;

/* ——— слова 18+ и связанные с ними (отдельно от мата) ——— */
var ADULT_RU_PATTERNS_ = [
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
var ADULT_EN_PATTERN_ = /^(?:sex(?:$|y|ier|iest|iness|ual|ing|ting|tape|toy|symbol|appeal|drive|life|offender|crime|addict|work|shop|doll|ism|ist|tortion|tort)|porn|naked|nude$|nudes$|nudity$|nudist|nsfw$|xxx$|erotic|erotica$|orgasm|masturbat|(?:blow|hand|foot|rim)job|boobs?$|boobies$|tits?$|tit(?:ty|ties)$|booty$|penis(?:es)?$|vagina|vulva|clitor|testicl|genital|sperm|semen$|cum(?:s|ming|shot)$|horny$|condom|prostitut|brothel|rap(?:e[ds]?|ing|ist|ists)$|incest|(?:pe|pae)dophil|bestiality$|zoophil|necrophil|abortion|contraceptiv|onlyfans$|hentai$|dildo|vibrator|strip(?:tease|per|pers)$|org(?:y|ies|ie)$|kinky$|fetish|bdsm$|milf$|threesome$|gangbang|creampie$|sext$|fap(?:s|ping|ped)?$|pedo$)/;

function normProfanity_(text) {
  return String(text || '').toLowerCase().replace(/ё/g, 'е');
}

function profanityHits_(text) {
  var hits = [];
  if (!text) return hits;
  var re = /[A-Za-zА-Яа-яЁёІіЇїЄєҐґ0-9]+/g;
  var m;
  while ((m = re.exec(String(text)))) {
    var word = normProfanity_(m[0]);
    var bad = EN_PATTERN_.test(word) || EN_EXACT_.test(word);
    if (!bad) {
      for (var i = 0; i < RU_PATTERNS_.length; i++) {
        if (RU_PATTERNS_[i].test(word)) { bad = true; break; }
      }
    }
    if (bad && hits.indexOf(word) === -1) hits.push(word);
  }
  return hits;
}

function hasProfanity_(text) {
  return profanityHits_(text).length > 0;
}

function adultHits_(text) {
  var hits = [];
  if (!text) return hits;
  var re = /[A-Za-zА-Яа-яЁёІіЇїЄєҐґ0-9]+/g;
  var m;
  while ((m = re.exec(String(text)))) {
    var word = normProfanity_(m[0]);
    var bad = ADULT_EN_PATTERN_.test(word);
    if (!bad) {
      for (var i = 0; i < ADULT_RU_PATTERNS_.length; i++) {
        if (ADULT_RU_PATTERNS_[i].test(word)) { bad = true; break; }
      }
    }
    if (bad && hits.indexOf(word) === -1) hits.push(word);
  }
  return hits;
}

function hasAdult_(text) {
  return adultHits_(text).length > 0;
}

function mergeUnique_(target, source) {
  for (var i = 0; i < source.length; i++) {
    if (target.indexOf(source[i]) === -1) target.push(source[i]);
  }
}

/* ——— сопоставление названия и исполнителя ——— */
var TRANSLIT_ = {
  'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh',
  'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o',
  'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'c',
  'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu',
  'я': 'ya', 'і': 'i', 'ї': 'i', 'є': 'e', 'ґ': 'g'
};
var STOP_WORDS_ = {
  feat: 1, ft: 1, and: 1, the: 1, prod: 1, by: 1, official: 1, music: 1,
  video: 1, remix: 1, edit: 1, radio: 1, version: 1, with: 1, presents: 1, present: 1
};

function translit_(s) {
  return String(s || '').toLowerCase().replace(/[а-яёіїєґ]/g, function (c) {
    return TRANSLIT_[c] !== undefined ? TRANSLIT_[c] : c;
  });
}

/* Приводит русский и латинский варианты к одному виду: Мияги/Miyagi, Xcho/Хчо, Бьянка/Bianka… */
function normKey_(s) {
  return translit_(s)
    .replace(/dzh/g, 'j').replace(/dj/g, 'j')
    .replace(/kh/g, 'h').replace(/ph/g, 'f')
    .replace(/ck/g, 'k').replace(/x/g, 'h')
    .replace(/y/g, 'i').replace(/w/g, 'v')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function tokenSet_(s) {
  var arr = normKey_(s).split(' ');
  var set = {};
  for (var i = 0; i < arr.length; i++) {
    var w = arr[i];
    if (w.length > 1 && !STOP_WORDS_[w]) set[w] = true;
  }
  return set;
}

function setSize_(set) {
  var n = 0;
  for (var k in set) if (Object.prototype.hasOwnProperty.call(set, k)) n++;
  return n;
}

function overlapSets_(a, b) {
  var n = 0;
  for (var k in a) {
    if (Object.prototype.hasOwnProperty.call(a, k) && Object.prototype.hasOwnProperty.call(b, k)) n++;
  }
  return n;
}

function cleanTitle_(t) {
  return String(t || '').replace(/[«»"]/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanArtist_(a) {
  return String(a || '').replace(/\s+/g, ' ').trim();
}

function extractLyrics_(item) {
  var t = typeof item.plainLyrics === 'string' ? item.plainLyrics.trim() : '';
  if (!t && typeof item.syncedLyrics === 'string') {
    t = item.syncedLyrics.replace(/\[\d+:\d+(?:[.:]\d+)?\]/g, ' ').trim();
  }
  return t;
}

function pickBestCandidates_(data, title, artist) {
  var qt = tokenSet_(title);
  var qa = tokenSet_(artist);
  var qtSize = setSize_(qt);
  var qaSize = setSize_(qa);
  var out = [];
  if (!qtSize || !qaSize || !Array.isArray(data)) return out;
  var normTitle = normKey_(title);

  for (var i = 0; i < data.length; i++) {
    var item = data[i];
    if (!item || typeof item !== 'object') continue;
    var lyrics = extractLyrics_(item);
    if (!lyrics) continue;
    var ct = tokenSet_(item.trackName || '');
    var ca = tokenSet_(item.artistName || '');
    var to = overlapSets_(qt, ct);
    if (to < 1) continue;
    var ao = overlapSets_(qa, ca);
    if (ao < 1) continue;
    var qCover = to / qtSize;
    var cCover = setSize_(ct) ? to / setSize_(ct) : 0;
    if (qCover < 0.6 && !(qCover >= 0.5 && cCover >= 0.8)) continue;
    var exactT = normKey_(item.trackName || '') === normTitle;
    var score = ao * 5 + qCover * 4 + cCover + (exactT ? 3 : 0) + Math.min(1, lyrics.length / 500);
    out.push({ item: item, lyrics: lyrics, score: score });
  }
  out.sort(function (a, b) { return b.score - a.score; });
  return out;
}

/* ——— запросы к LRCLIB ——— */
function fetchLrclib_(params, ctx) {
  var url = LRCLIB_SEARCH_URL + params;
  var attempts = ctx.retries || 3;
  for (var attempt = 0; attempt < attempts; attempt++) {
    if (ctx.lastAt) {
      var wait = LRCLIB_DELAY_MS - (Date.now() - ctx.lastAt);
      if (wait > 0) Utilities.sleep(wait);
    }
    ctx.lastAt = Date.now();
    ctx.req = (ctx.req || 0) + 1;
    var res;
    try {
      res = UrlFetchApp.fetch(url, {
        muteHttpExceptions: true,
        headers: { 'User-Agent': 'NovogodniyPlaylist/1.0' }
      });
    } catch (e) {
      ctx.errors = (ctx.errors || 0) + 1;
      Utilities.sleep(1200);
      continue;
    }
    var code = res.getResponseCode();
    if (code === 200) {
      try {
        var data = JSON.parse(res.getContentText());
        if (Array.isArray(data)) return data;
      } catch (e2) {}
      ctx.errors = (ctx.errors || 0) + 1;
      return null;
    }
    if (code === 429) {
      ctx.errors = (ctx.errors || 0) + 1;
      Utilities.sleep(4000 + attempt * 3000);
      continue;
    }
    if (code >= 500) {
      ctx.errors = (ctx.errors || 0) + 1;
      Utilities.sleep(1200);
      continue;
    }
    ctx.errors = (ctx.errors || 0) + 1;
    return null;
  }
  return null;
}

function lookupSingleLyrics_(title, artist, ctx) {
  var t = cleanTitle_(title);
  var a = cleanArtist_(artist);
  var empty = { status: 'unknown', adultStatus: 'unknown', hits: [], adultHits: [], matched: null, queries: 0 };
  if (!t || !a) return empty;

  var errBefore = ctx.errors || 0;
  var queries = [
    'track_name=' + encodeURIComponent(t) + '&artist_name=' + encodeURIComponent(a),
    'track_name=' + encodeURIComponent(t)
  ];
  var allCands = [];
  var attempts = 0;
  var triedDash = false;
  var dash = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dash && dash[1].trim().length >= 2 && dash[2].trim().length >= 2) triedDash = true;

  for (var q = 0; q < queries.length; q++) {
    if (ctx.stopAt && Date.now() > ctx.stopAt) break;
    attempts++;
    var data = fetchLrclib_(queries[q], ctx);
    if (Array.isArray(data) && data.length) {
      allCands = allCands.concat(pickBestCandidates_(data, t, a));
    }
    if (allCands.length) break;
  }

  /* Запасной вариант: «Исполнитель - Название» в поле названия. */
  if (!allCands.length && triedDash && !(ctx.stopAt && Date.now() > ctx.stopAt)) {
    var dashTitle = dash[2].trim();
    var dashArtist = a + ' ' + dash[1].trim();
    var dashQueries = [
      'track_name=' + encodeURIComponent(dashTitle) + '&artist_name=' + encodeURIComponent(dashArtist),
      'track_name=' + encodeURIComponent(dashTitle)
    ];
    for (var dq = 0; dq < dashQueries.length; dq++) {
      if (ctx.stopAt && Date.now() > ctx.stopAt) break;
      attempts++;
      var dashData = fetchLrclib_(dashQueries[dq], ctx);
      if (Array.isArray(dashData) && dashData.length) {
        allCands = allCands.concat(pickBestCandidates_(dashData, dashTitle, dashArtist));
      }
      if (allCands.length) break;
    }
  }

  allCands.sort(function (a, b) { return b.score - a.score; });
  if (!allCands.length) {
    return { status: 'unknown', adultStatus: 'unknown', hits: [], adultHits: [], matched: null, queries: attempts, softError: (ctx.errors || 0) !== errBefore };
  }

  var top = allCands[0];
  var hits = [];
  var adultHits = [];
  var matched = null;
  for (var i = 0; i < allCands.length; i++) {
    var c = allCands[i];
    if (c.score < top.score - 3) break;
    var h = profanityHits_(c.lyrics);
    var ah = adultHits_(c.lyrics);
    if (h.length) mergeUnique_(hits, h);
    if (ah.length) mergeUnique_(adultHits, ah);
    if ((h.length || ah.length) && !matched) matched = c;
  }
  return {
    status: hits.length ? 'yes' : 'no',
    adultStatus: adultHits.length ? 'yes' : 'no',
    hits: hits,
    adultHits: adultHits,
    matched: matched || top,
    queries: attempts,
    softError: false
  };
}

function combinePartResults_(results) {
  var anyMat = false;
  var anyAdult = false;
  var matUnknown = false;
  var adultUnknown = false;
  var hits = [];
  var adultHits = [];
  var matched = null;
  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    if (r.status === 'yes') {
      anyMat = true;
      mergeUnique_(hits, r.hits || []);
    } else if (r.status === 'unknown') {
      matUnknown = true;
    }
    if (r.adultStatus === 'yes') {
      anyAdult = true;
      mergeUnique_(adultHits, r.adultHits || []);
    } else if (r.adultStatus === 'unknown') {
      adultUnknown = true;
    }
    if (!matched && r.matched) matched = r.matched;
  }
  return {
    status: anyMat ? 'yes' : (matUnknown ? 'unknown' : 'no'),
    adultStatus: anyAdult ? 'yes' : (adultUnknown ? 'unknown' : 'no'),
    hits: hits,
    adultHits: adultHits,
    matched: matched
  };
}

function lookupLyricsStatus_(title, artist, ctx) {
  var t = cleanTitle_(title);
  var parts = t.split(/[,;]/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 2; });

  if (parts.length >= 2) {
    var whole = lookupSingleLyrics_(title, artist, ctx);
    if (whole.status !== 'unknown' || whole.adultStatus !== 'unknown') return whole;

    var results = [];
    var totalQ = whole.queries;
    for (var i = 0; i < parts.length; i++) {
      if (!setSize_(tokenSet_(parts[i]))) continue;
      if (ctx.stopAt && Date.now() > ctx.stopAt) {
        results.push({ status: 'unknown', adultStatus: 'unknown', hits: [], adultHits: [], matched: null });
        break;
      }
      var r = lookupSingleLyrics_(parts[i], artist, ctx);
      totalQ += r.queries;
      if (r.matched) r.matched.part = parts[i];
      results.push(r);
    }
    if (!results.length) {
      return { status: 'unknown', adultStatus: 'unknown', hits: [], adultHits: [], matched: null, queries: totalQ };
    }
    var combined = combinePartResults_(results);
    combined.queries = totalQ;
    return combined;
  }

  return lookupSingleLyrics_(title, artist, ctx);
}

/* ——— кэш результатов проверки (CacheService, до 6 часов) ——— */
function hashStr_(str) {
  var h = 5381;
  for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function lyricsCacheKey_(title, artist) {
  return 'lyr_' + LYRICS_CACHE_VERSION + '_' + hashStr_(normKey_(title) + '|' + normKey_(artist));
}

function getScriptCache_() {
  try { return CacheService.getScriptCache(); } catch (e) { return null; }
}

function checkLyricsCached_(title, artist, ctx) {
  var cache = getScriptCache_();
  var key = lyricsCacheKey_(title, artist);
  if (cache) {
    try {
      var saved = cache.get(key);
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed && /^(yes|no|unknown)$/.test(parsed.s) && /^(yes|no|unknown)$/.test(parsed.a)) {
          ctx.cacheHits = (ctx.cacheHits || 0) + 1;
          return { status: parsed.s, adultStatus: parsed.a, hits: [], adultHits: [], matched: null, queries: 0, cached: true };
        }
      }
    } catch (e) {}
  }
  var res = lookupLyricsStatus_(title, artist, ctx);
  var uncertain = res.status === 'unknown' || res.adultStatus === 'unknown';
  if (cache && !(uncertain && res.softError)) {
    try { cache.put(key, JSON.stringify({ s: res.status, a: res.adultStatus }), uncertain ? 3600 : 21600); } catch (e2) {}
  }
  return res;
}

/* ——— таблица ——— */
function getSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Дата', 'Класс', 'Песня', 'Исполнитель', 'Ссылка', 'Комментарий', 'Нецензурная лексика', 'ID', 'ID устройства', '18+']);
    sheet.getRange(1, 1, 1, 10).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 70);
    sheet.setColumnWidth(3, 220);
    sheet.setColumnWidth(4, 190);
    sheet.setColumnWidth(5, 260);
    sheet.setColumnWidth(6, 260);
    sheet.setColumnWidth(7, 150);
    sheet.setColumnWidth(8, 190);
    sheet.setColumnWidth(9, 200);
    sheet.setColumnWidth(10, 150);
  }
  if (String(sheet.getRange(1, 9).getValue()).trim() === '') {
    sheet.getRange(1, 9).setValue('ID устройства').setFontWeight('bold');
    sheet.setColumnWidth(9, 200);
  }
  if (String(sheet.getRange(1, 10).getValue()).trim() === '') {
    sheet.getRange(1, 10).setValue('18+').setFontWeight('bold');
    sheet.setColumnWidth(10, 150);
  }
  return sheet;
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function clean_(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function rowToVote_(row) {
  var mark = String(row[6] == null ? '' : row[6]).trim().toLowerCase();
  var adultMark = String(row[9] == null ? '' : row[9]).trim().toLowerCase();
  return {
    id: String(row[7] || ''),
    'class': Number(row[1]),
    title: String(row[2] || ''),
    artist: String(row[3] || ''),
    link: String(row[4] || ''),
    comment: String(row[5] || ''),
    nsfw: mark === 'да' || row[6] === true || mark === 'true',
    adult: adultMark === 'да' || row[9] === true || adultMark === 'true',
    createdAt: row[0] instanceof Date ? row[0].toISOString() : String(row[0] || '')
  };
}

/** GET: список заявок для вкладки «Результаты». */
function doGet(e) {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  var votes = [];
  if (last > 1) {
    var rows = sheet.getRange(2, 1, last - 1, 10).getValues();
    for (var i = 0; i < rows.length; i++) {
      var vote = rowToVote_(rows[i]);
      if (vote.title || vote.artist) votes.push(vote);
    }
  }
  return json_(votes);
}

function findVoteRow_(sheet, id, voterId) {
  var last = sheet.getLastRow();
  if (last <= 1) return '';
  var rows = sheet.getRange(2, 8, last - 1, 2).getValues(); // H — ID, I — ID устройства
  var voterFound = false;
  for (var i = 0; i < rows.length; i++) {
    if (id && String(rows[i][0]) === id) return 'id';
    if (voterId && String(rows[i][1] || '').trim() === voterId) voterFound = true;
  }
  return voterFound ? 'voter' : '';
}

function appendVoteOnce_(row, id, voterId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = getSheet_();
    var dup = findVoteRow_(sheet, id, voterId);
    if (dup) return dup;
    sheet.appendRow(row);
    return 'ok';
  } finally {
    lock.releaseLock();
  }
}

/** POST: новая заявка. Тело — JSON {action:'add', vote:{...}}. */
function doPost(e) {
  var DUPLICATE_ERROR = 'С этого устройства заявка уже отправлена. Одна заявка с устройства — повторно отправить песню нельзя. Если нужно что-то изменить, обратись к организаторам.';
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);
    if (body.action !== 'add' || !body.vote) {
      return json_({ ok: false, error: 'Некорректный запрос' });
    }
    if (!VOTING_OPEN) {
      return json_({
        ok: false,
        code: 'CLOSED',
        error: 'Голосование завершено. Сейчас можно только смотреть результаты.'
      });
    }

    var v = body.vote;
    var cls = Number(v['class']);
    if (VALID_CLASSES.indexOf(cls) === -1) {
      return json_({ ok: false, error: 'Неверный класс' });
    }

    var title = clean_(v.title, MAX_TITLE);
    var artist = clean_(v.artist, MAX_ARTIST);
    var comment = clean_(v.comment, MAX_COMMENT);
    var link = String(v.link || '').trim().slice(0, MAX_LINK);
    if (title.length < 2 || artist.length < 2) {
      return json_({ ok: false, error: 'Не хватает названия песни или исполнителя' });
    }
    if (link && !/^https?:\/\//i.test(link)) link = '';

    var voterId = String(v.voterId || '').trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(voterId)) {
      return json_({ ok: false, code: 'VOTER', error: 'Не удалось определить устройство. Обнови страницу и попробуй ещё раз.' });
    }

    var created = v.createdAt ? new Date(v.createdAt) : new Date();
    if (isNaN(created.getTime())) created = new Date();
    var id = String(v.id || ('v_' + Date.now())).slice(0, 100);

    /* 1. Ранняя проверка дублей: не ищем текст песни, если устройство уже голосовало. */
    var earlyDup = findVoteRow_(getSheet_(), id, voterId);
    if (earlyDup === 'id') return json_({ ok: true, duplicate: true });
    if (earlyDup === 'voter') return json_({ ok: false, code: 'DUPLICATE', error: DUPLICATE_ERROR });

    var fieldBad = hasProfanity_(title) || hasProfanity_(artist) || hasProfanity_(comment);
    var fieldAdult = hasAdult_(title) || hasAdult_(artist) || hasAdult_(comment);
    if (fieldAdult || v.adult === true) {
      return json_({
        ok: false,
        code: 'ADULT',
        error: 'В названии, исполнителе или комментарии есть слова 18+. Такие заявки не принимаются — выбери песню без содержания 18+.'
      });
    }
    if (cls <= 8 && (fieldBad || v.nsfw === true)) {
      return json_({
        ok: false,
        code: 'PROFANITY',
        error: 'Для 5–8 классов нельзя: в названии, исполнителе или комментарии есть нецензурное слово.'
      });
    }

    /* Автопроверка: мат и 18+ в полях заявки или в тексте песни (LRCLIB). */
    var lyrics;
    try {
      lyrics = checkLyricsCached_(title, artist, { req: 0, lastAt: 0, errors: 0, retries: 3 });
    } catch (lyrErr) {
      lyrics = { status: 'unknown', adultStatus: 'unknown' };
    }

    /* Слова 18+ в тексте песни — заявка не принимается (для всех классов). */
    if (lyrics.adultStatus === 'yes') {
      return json_({
        ok: false,
        code: 'ADULT',
        error: 'В тексте песни найдены слова 18+. Такая заявка не принимается — выбери песню без содержания 18+.'
      });
    }

    var hasMat = fieldBad || v.nsfw === true || lyrics.status === 'yes';
    var mark = hasMat ? 'да' : (lyrics.status === 'no' ? 'нет' : 'не проверено');
    var adultMark = lyrics.adultStatus === 'no' ? 'нет' : 'не проверено';

    /* 2. Под замком ещё раз проверяем дубли и добавляем строку. */
    var saved = appendVoteOnce_([created, cls, title, artist, link, comment, mark, id, voterId, adultMark], id, voterId);
    if (saved === 'id') return json_({ ok: true, duplicate: true });
    if (saved === 'voter') return json_({ ok: false, code: 'DUPLICATE', error: DUPLICATE_ERROR });
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: 'Ошибка сервера: ' + (err && err.message ? err.message : err) });
  }
}

/* ——— проверка уже существующих строк ——— */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('🎄 Плейлист')
      .addItem('Проверить тексты песен', 'recheckAllRows')
      .addToUi();
  } catch (e) {}
}

function recheckAllRows() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    ss.toast('Заявок пока нет.');
    return;
  }

  var props = PropertiesService.getScriptProperties();
  var cursorRaw = props.getProperty(RECHECK_CURSOR_KEY);
  var startRow = Number(cursorRaw) || 2;
  if (startRow < 2) startRow = 2;
  if (startRow > lastRow) {
    props.deleteProperty(RECHECK_CURSOR_KEY);
    props.deleteProperty(RECHECK_TOTALS_KEY);
    cursorRaw = null;
    startRow = 2;
  }

  var totals = { rows: 0, matYes: 0, matNo: 0, matUnknown: 0, adultYes: 0, adultNo: 0, adultUnknown: 0 };
  var countKeys = ['rows', 'matYes', 'matNo', 'matUnknown', 'adultYes', 'adultNo', 'adultUnknown'];
  if (cursorRaw) {
    try {
      var savedTotals = JSON.parse(props.getProperty(RECHECK_TOTALS_KEY) || '{}');
      if (savedTotals && savedTotals.rows) {
        for (var ck = 0; ck < countKeys.length; ck++) totals[countKeys[ck]] = Number(savedTotals[countKeys[ck]]) || 0;
      }
    } catch (e0) {}
  } else {
    props.deleteProperty(RECHECK_TOTALS_KEY);
  }

  var rows = sheet.getRange(startRow, 1, lastRow - startRow + 1, 10).getValues();
  var ctx = { req: 0, lastAt: 0, errors: 0, retries: 4, stopAt: Date.now() + RECHECK_BUDGET_MS };
  var processed = 0;
  var counts = { matYes: 0, matNo: 0, matUnknown: 0, adultYes: 0, adultNo: 0, adultUnknown: 0 };

  for (var i = 0; i < rows.length; i++) {
    if (Date.now() > ctx.stopAt) break;
    var title = clean_(rows[i][2], MAX_TITLE);
    var artist = clean_(rows[i][3], MAX_ARTIST);
    var comment = clean_(rows[i][5], MAX_COMMENT);
    var mark, adultMark;

    if (title.length < 2 || artist.length < 2) {
      mark = 'не проверено';
      adultMark = 'не проверено';
      counts.matUnknown++;
      counts.adultUnknown++;
    } else {
      var res;
      try {
        res = checkLyricsCached_(title, artist, ctx);
      } catch (e) {
        res = { status: 'unknown', adultStatus: 'unknown' };
      }
      var fieldBad = hasProfanity_(title) || hasProfanity_(artist) || hasProfanity_(comment);
      var fieldAdult = hasAdult_(title) || hasAdult_(artist) || hasAdult_(comment);
      if (fieldBad || res.status === 'yes') {
        mark = 'да';
        counts.matYes++;
      } else if (res.status === 'no') {
        mark = 'нет';
        counts.matNo++;
      } else {
        mark = 'не проверено';
        counts.matUnknown++;
      }
      if (fieldAdult || res.adultStatus === 'yes') {
        adultMark = 'да';
        counts.adultYes++;
      } else if (res.adultStatus === 'no') {
        adultMark = 'нет';
        counts.adultNo++;
      } else {
        adultMark = 'не проверено';
        counts.adultUnknown++;
      }
    }
    rows[i][6] = mark;
    rows[i][9] = adultMark;
    processed++;

    if (processed % 10 === 0) {
      ss.toast('Проверяю тексты: ' + processed + ' из ' + rows.length + '…', 'Плейлист', 4);
    }
  }

  if (processed > 0) {
    var matCol = rows.slice(0, processed).map(function (r) { return [r[6]]; });
    var adultCol = rows.slice(0, processed).map(function (r) { return [r[9]]; });
    sheet.getRange(startRow, 7, processed, 1).setValues(matCol);
    sheet.getRange(startRow, 10, processed, 1).setValues(adultCol);
  }
  totals.rows += processed;
  totals.matYes += counts.matYes;
  totals.matNo += counts.matNo;
  totals.matUnknown += counts.matUnknown;
  totals.adultYes += counts.adultYes;
  totals.adultNo += counts.adultNo;
  totals.adultUnknown += counts.adultUnknown;

  if (processed < rows.length) {
    var nextRow = startRow + processed;
    props.setProperty(RECHECK_CURSOR_KEY, String(nextRow));
    props.setProperty(RECHECK_TOTALS_KEY, JSON.stringify(totals));
    ss.toast('Обработано ' + processed + ' строк (до строки ' + (nextRow - 1) + ' из ' + lastRow + '). Нажми ещё раз «🎄 Плейлист → Проверить тексты песен», чтобы продолжить.', 'Плейлист', 12);
  } else {
    props.deleteProperty(RECHECK_CURSOR_KEY);
    props.deleteProperty(RECHECK_TOTALS_KEY);
    ss.toast('Готово! Всего проверено строк: ' + totals.rows +
      ' · с матом: ' + totals.matYes + ' · без мата: ' + totals.matNo + ' (не проверено ' + totals.matUnknown + ')' +
      ' · с 18+: ' + totals.adultYes + ' · без 18+: ' + totals.adultNo + ' (не проверено ' + totals.adultUnknown + ').', 'Плейлист', 15);
  }
}
