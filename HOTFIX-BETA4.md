# MathFlow Beta 4 — исправление загрузки JavaScript

Только для Desktop 2.0 Beta 4. Сделайте резервную копию server.mjs и tests/desktop.test.mjs, распакуйте с заменой этих файлов. Если сервер содержит собственные изменения, вместо замены добавьте в объект const files запись `'/dist/tour.js':['dist/tour.js','text/javascript; charset=utf-8'],`.

Выполните npm run build, npm test, npm --prefix desktop start.

Исправлен HTTP 404 для tour.js; добавлена проверка реальной HTTP-загрузки графа статических модулей и CSS. Проверены 90 тестов Node и 26 Python на сохранённых исходниках Beta 4. Windows Electron и реальная нейросеть не запускались.
