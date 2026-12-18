# KHALIL COFFEE

🌐 **Рабочий сайт:** https://khalil-coffee-production.up.railway.app/

**Проверка API:** https://khalil-coffee-production.up.railway.app/api/health  
**Меню из базы:** https://khalil-coffee-production.up.railway.app/api/products


Учебный проект кофейни: адаптивный сайт, Node.js API, PostgreSQL и Android WebView-приложение.

## Функции
- Каталог напитков загружается из PostgreSQL.
- Корзина и оформление заказа через API; цена проверяется сервером.
- ИИ-бариста: локальный алгоритм ранжирования напитков по погоде, времени суток, вкусу и бюджету. Это экспертная логика, не генеративная модель и не требует API-ключа.
- Голосовой заказ: Web Speech API (если браузер/устройство поддерживает распознавание речи); есть текстовый резервный ввод.
- Бонусы: 5% от заказа в локальном профиле. QR-код формируется внешним QR-сервисом при наличии интернета.
- Android APK: WebView-оболочка, собирается GitHub Actions.

## Требования
- Node.js 18+
- PostgreSQL 13+
- Java 17 и Android SDK для локальной сборки APK (или GitHub Actions)

## Запуск сайта
1. Создать PostgreSQL database.
2. Скопировать .env.example в .env и задать DATABASE_URL.
3. Выполнить:

```bash
npm install
npm start
```

Открыть http://localhost:3000. Проверка API: http://localhost:3000/api/health.

Пример DATABASE_URL:
`postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require`

Не публикуйте .env и реальные пароли в GitHub.

## База данных
При запуске сервер автоматически создаёт таблицы categories, drinks, employees, customers, orders, order_items и добавляет демо-меню. Поля и связи описаны в schema.sql.

## APK
Workflow: .github/workflows/android-apk.yml. После push откройте вкладку Actions, выберите успешный запуск **Build KHALIL COFFEE APK**, скачайте artifact **KHALIL-COFFEE-APK**. Это debug APK для установки на Android, не релиз для Google Play.

## API
- GET /api/health
- GET /api/products
- POST /api/orders
- GET /api/orders?phone=...

## Важно для демонстрации
Для сайта с базой данных необходим действующий PostgreSQL DATABASE_URL в окружении хостинга. Без него интерфейс откроется, но меню/заказы из БД работать не будут. Голосовое распознавание зависит от поддержки браузера и разрешения микрофона. ИИ-бариста работает локально на правилах и баллах.
