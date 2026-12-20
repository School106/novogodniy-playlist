/**
 * Новогодний плейлист — приём заявок в Google Таблицу.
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
 * Данные из этой таблицы — источник правды для вкладки «Результаты» на сайте.
 */

var SHEET_NAME = 'Заявки';
var MAX_TITLE = 90;
var MAX_ARTIST = 70;
var MAX_COMMENT = 180;
var MAX_LINK = 300;
var VALID_CLASSES = [5, 6, 7, 8, 9, 10, 11];

function getSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Дата', 'Класс', 'Песня', 'Исполнитель', 'Ссылка', 'Комментарий', 'Нецензурная лексика', 'ID']);
    sheet.getRange(1, 1, 1, 8).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 70);
    sheet.setColumnWidth(3, 220);
    sheet.setColumnWidth(4, 190);
    sheet.setColumnWidth(5, 260);
    sheet.setColumnWidth(6, 260);
    sheet.setColumnWidth(7, 150);
    sheet.setColumnWidth(8, 190);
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
  return {
    id: String(row[7] || ''),
    'class': Number(row[1]),
    title: String(row[2] || ''),
    artist: String(row[3] || ''),
    link: String(row[4] || ''),
    comment: String(row[5] || ''),
    nsfw: row[6] === 'да' || row[6] === true || String(row[6]).toUpperCase() === 'TRUE',
    createdAt: row[0] instanceof Date ? row[0].toISOString() : String(row[0] || '')
  };
}

/** GET: список заявок для вкладки «Результаты». */
function doGet(e) {
  var sheet = getSheet_();
  var last = sheet.getLastRow();
  var votes = [];
  if (last > 1) {
    var rows = sheet.getRange(2, 1, last - 1, 8).getValues();
    for (var i = 0; i < rows.length; i++) {
      var vote = rowToVote_(rows[i]);
      if (vote.title || vote.artist) votes.push(vote);
    }
  }
  return json_(votes);
}

/** POST: новая заявка. Тело — JSON {action:'add', vote:{...}}. */
function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);
    if (body.action !== 'add' || !body.vote) {
      return json_({ ok: false, error: 'Некорректный запрос' });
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

    var created = v.createdAt ? new Date(v.createdAt) : new Date();
    if (isNaN(created.getTime())) created = new Date();
    var id = String(v.id || ('v_' + Date.now()));
    var nsfw = v.nsfw ? 'да' : 'нет';

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      var last = sheet.getLastRow();
      if (last > 1) {
        var ids = sheet.getRange(2, 8, last - 1, 1).getValues();
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === id) return json_({ ok: true, duplicate: true });
        }
      }
      sheet.appendRow([created, cls, title, artist, link, comment, nsfw, id]);
    } finally {
      lock.releaseLock();
    }

    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: 'Ошибка сервера: ' + (err && err.message ? err.message : err) });
  }
}
