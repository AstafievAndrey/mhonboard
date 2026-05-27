# Onboard: тестовый проект (PHP + MySQL + Docker)

Небольшой full-stack проект: лента сообщений с авторизацией, ролями пользователей и модерацией статусов. 
Потенциальное применение не определено (сделано намерено абстрактно, чтобы у Вас не возникло ощущения, что это реальный таск - 
слышал что на рынке такое до сих пор встречается)

## Что реализовано

- Вход по сессии (`login/logout/me`)
- Роли пользователей: `user` и `admin`
- Сообщения со статусами: `pending`, `approved`, `rejected`
- Ограничение видимости:
  - всем доступны только `approved`
  - `admin` видит все статусы
- Для `admin` во фронтенде доступны кнопки смены статуса сообщения

## Требования

- Docker
- Docker Compose

## Структура проекта

- `index.html` - фронтенд
- `index.css` - стили
- `api/index.php` - API и логика работы с БД
- `Dockerfile` - образ PHP/Apache
- `docker-compose.yml` - сервисы `web` и `db`

## Важные материалы

- `TASKS.md` - список задач тестового задания и критерии готовности
- `POTENTIAL_PROBLEMS.md` - частые проблемы при локальном запуске и подсказки по их решению

## Быстрый запуск

1. Соберите и запустите контейнеры:

```bash
docker compose up --build
```

2. Откройте приложение в браузере:

```text
http://localhost:8026
```

## Тестовые пользователи

- `simpleuser` (роль `user`)
- `adminuser` (роль `admin`)
- Пароль для обоих: `changeme`

Пользователи создаются автоматически при старте API.

## Подключение к MySQL

Вариант 1 (через контейнер, не требует локального mysql-клиента):

```bash
docker compose exec db mysql -uuser -ppass testdb
```

Вариант 2 (через localhost, если mysql-клиент установлен локально):

```bash
mysql -h 127.0.0.1 -P 3326 -u user -p
```

После ввода пароля можно выбрать БД командой:

```sql
USE testdb;
```

Параметры подключения соответствуют значениям из `docker-compose.yml`.

## Основные API-эндпоинты

- `GET /api/index.php?action=list` - получить список сообщений
- `POST /api/index.php?action=add` - добавить сообщение (только для авторизованного)
- `POST /api/index.php?action=login` - вход
- `GET /api/index.php?action=me` - текущий пользователь из сессии
- `POST /api/index.php?action=logout` - выход
- `POST /api/index.php?action=set_status` - сменить статус сообщения (только `admin`)

## Примеры запросов

### Вход

```bash
curl -i -c cookies.txt -X POST "http://localhost:8026/api/index.php?action=login" \
  -H "Content-Type: application/json" \
  -d '{"username":"adminuser","password":"changeme"}'
```

### Проверка сессии

```bash
curl -i -b cookies.txt "http://localhost:8026/api/index.php?action=me"
```

### Добавление сообщения

```bash
curl -i -b cookies.txt -X POST "http://localhost:8026/api/index.php?action=add" \
  -H "Content-Type: application/json" \
  -d '{"text":"Привет, мир"}'
```

### Смена статуса (admin)

```bash
curl -i -b cookies.txt -X POST "http://localhost:8026/api/index.php?action=set_status" \
  -H "Content-Type: application/json" \
  -d '{"id":1,"status":"approved"}'
```

## Остановка проекта

```bash
docker compose down
```

Если нужно удалить данные БД (volume):

```bash
docker compose down -v
```
