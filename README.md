# dada_dom.kg — интернет-магазин и складской учёт

Next.js 15 (App Router, TypeScript) на Vercel + Firebase: Cloud Firestore, Authentication, Cloud Storage. SQL-базы нет.

## Как устроено

- **Витрина**: каталог читается из Firestore на сервере (кэш 5 минут + мгновенный сброс при любом изменении товаров, цен, остатков).
- **Деньги и склад**: только через API на Vercel (firebase-admin, `runTransaction`). Клиентам запись в `stock`, `costs`, `movements`, `orderCosts`, `dailyStats` запрещена правилами. Суммы хранятся в тыйынах (целые числа).
- **Роли** (custom claims в Firebase Auth): `owner`, `manager`, `storekeeper`, `cashier`, `customer`. Новый пользователь, вошедший через Google или SMS, всегда `customer`. Роль выдаёт только владелец в админке (`/admin/users`, API `/api/admin/set-role`).
- **Фото**: Cloud Storage (`products/…`), читать может любой, загружать владелец и менеджер, до 5 МБ.
- **Себестоимость**: средневзвешенная, считается при проведении прихода. Менеджер и продавец её не видят.

## Запуск локально (эмуляторы, без интернета и ключей)

Нужны Node 22 и Java 21 (для эмулятора Firestore).

```bash
npm install
cp .env.example .env.local     # раскомментируйте блок «Локальная разработка на эмуляторах»
npm run emulators              # Auth :9099, Firestore :8080, Storage :9199, UI :4000
npm run set-owner              # владелец iskak2512@gmail.com (в другом терминале)
npm run dev
```

Каталог из JSON: `npm run import -- путь/к/catalog.json [папка-с-картинками]`.

## Тесты

```bash
npm test            # правила Firestore + бизнес-логика на эмуляторах
npm run test:rules  # только правила
```

Проверяется: покупатель не читает себестоимость и чужие заказы, менеджер не видит прибыль, с клиента нельзя писать в остатки, проведённый приход даёт «В наличии», продажа списывает остаток и обновляет дневную статистику, продажа сверх остатка отклоняется.

## Настройка Firebase (один раз, делает владелец проекта)

Два проекта: `dada-dom-dev` (разработка) и `dada-dom-prod` (бой). Тарифный план **Blaze** нужен для Cloud Storage и SMS-входа (лимиты бесплатных квот остаются).

1. Console → **Authentication** → Sign-in method: включить **Google** и **Phone**. Authorized domains: добавить домен сайта и `*.vercel.app`-превью.
2. **Firestore Database** (режим production) и **Storage** — создать, регион ближе к Бишкеку (например `europe-west`).
3. Project settings → Your apps → Web app: скопировать конфиг в `NEXT_PUBLIC_FIREBASE_*`.
4. Project settings → Service accounts → Generate new private key. Закодировать JSON в base64 и положить в `FIREBASE_SERVICE_ACCOUNT` (только в переменные Vercel). Файл ключа не коммитить.
5. Задеплоить правила и индексы: `npx firebase deploy --only firestore:rules,firestore:indexes,storage --project dada-dom-prod` (или GitHub Actions: секрет `FIREBASE_SERVICE_ACCOUNT_PROD`).
6. Первый владелец: `FIREBASE_SERVICE_ACCOUNT=… npm run set-owner iskak2512@gmail.com`, затем войти через Google на сайте и нажать «Перейти в кабинет» в профиле.
7. По желанию: **App Check** (reCAPTCHA Enterprise) и ограничение API-ключа по HTTP-referrer в Google Cloud Console.

## Деплой на Vercel

Репозиторий подключён к Vercel, ветка `main` → прод, остальные ветки → превью. Переменные окружения: см. `.env.example` (`NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_SITE_URL`, Finik, `MBANK_*`, `REVALIDATE_SECRET`). Отдельных шагов миграций нет.

## Увольнение сотрудника

В админке снять галочку «Активен» (или сменить роль на покупателя): аккаунт блокируется в Firebase Auth, сессии отзываются сразу.
