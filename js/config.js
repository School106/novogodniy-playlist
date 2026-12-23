/* Настройки сайта. Значения можно менять без правки остальных файлов. */
window.DISCO_CONFIG = {
  /* URL веб-приложения Google Apps Script (см. ИНСТРУКЦИЯ-результаты.md).
     Пример: "https://script.google.com/macros/s/ДЛИННЫЙ_КОД/exec"
     Пока строка пустая, заявки хранятся только в браузере (демо-режим). */
  apiUrl: "https://script.google.com/macros/s/AKfycbyGmmqtCRyG-BZLYUMO7BoFngye9Fx4eprFxV2NzNI-ZjN2xQyMErIjxjc0qYSjdQA/exec",
  phone: "+7 747 250 7680",
  phoneHref: "tel:+77472507680",
  storageKey: "ny-school-disco-votes-v1",
  /* Голосование завершено: сайт открывается сразу с результатами, форма скрыта.
     Чтобы снова разрешить заявки, поставь true (и в Code.gs VOTING_OPEN = true). */
  votingOpen: false
};
