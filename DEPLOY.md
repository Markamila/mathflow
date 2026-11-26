# MathFlow — Docker / Render

Обновление для MathFlow 1.0. Распакуйте в корень репозитория с заменой server.mjs и recognition_worker.py. Не удаляйте .venv. Перед коммитом проверьте git status и .gitignore (исключите .env, .venv, node_modules, модели и личные фотографии).

## Локальная проверка (необязательная)
`docker compose up --build` — при установленном Docker Desktop. Откройте http://localhost:3000/ink. Остановите Ctrl+C. Для обычного запуска без Docker используйте npm start как прежде.

## Render
1. Dashboard → New → Web Service → Git Provider → mathflow.
2. Branch main, Language Docker, Dockerfile Path ./Dockerfile, Root Directory пусто, Health Check Path /health.
3. Выберите тариф вручную. Для испытаний предпочтительны 4 GB RAM; 2 GB только экспериментально. 512 MB не рекомендуется. Стоимость подтвердите перед созданием сервиса.
4. Environment: MATHFLOW_ACCESS_PASSWORD = длинный уникальный пароль (секрет, не в Git), MATHFLOW_CPU_THREADS=2. Пользователь для входа: mathflow. RENDER_EXTERNAL_URL задаётся Render автоматически. Для другого домена установите MATHFLOW_PUBLIC_ORIGIN=https://ваш-домен без пути.
5. Deploy. Откройте адрес сервиса, войдите и проверьте /ink, /page, экспорт в Word.

Модели скачиваются при первом запросе, файловая система Render по умолчанию временная. /health проверяет HTTP, не модель. Один запрос Python обрабатывается одновременно; глобальный лимит распознавания 30 запросов/мин. Пароль — простой общий доступ для пилотного тестирования, не полноценная авторизация. Не публикуйте конфиденциальные фото. История и документы остаются в браузере; не синхронизируются между устройствами. Docker-сборка и реальная модель на Render требуют проверки.
