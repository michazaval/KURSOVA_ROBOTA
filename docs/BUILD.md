# Збірка, тести, запуск і пакування

Цей документ описує відтворювані команди для курсової версії FORGE (повністю офлайн). Команди нижче записано для оболонки bash (Linux/macOS) і перевірено на Ubuntu з JDK 21 та Maven 3.9; для Windows
дано варіант PowerShell там, де синтаксис відрізняється. Команди `mvn` однакові на всіх системах.

## Вимоги
- JDK 21 (наприклад, Eclipse Temurin) і Apache Maven 3.9+. Для прикладу запуску в bash потрібен OpenSSL.
- Для інтерфейсу (каталог `desktop/`, з'являється після злиття PR #10): Node.js 22 і npm.
- Для пакування Windows-архіву з Linux (`packaging/`, PR #23): `curl`, `unzip`, `zip`, `sha256sum`, `python3`.

## Збірка та тести Java-ядра й локального API
```bash
mvn -B clean install
```
Команда збирає модулі `core` і `desktop-api` та запускає всі тести JUnit (surefire 3.5.4 зафіксовано в батьківському `pom.xml`;
у журналі рядки `Tests run: N, Failures: 0`). Окремо один модуль: `mvn -B -pl core test`.

## Запуск локального API (для розробки)
```bash
export FORGE_API_TOKEN=$(openssl rand -hex 32)
export FORGE_DATA_DIR=./.local/forge-data
java -jar desktop-api/target/forge-desktop-api-0.1.0-SNAPSHOT.jar
```
PowerShell:
```powershell
$forgeTokenBytes = New-Object byte[] 32
$forgeRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $forgeRng.GetBytes($forgeTokenBytes) } finally { $forgeRng.Dispose() }
$env:FORGE_API_TOKEN = [BitConverter]::ToString($forgeTokenBytes).Replace('-', '').ToLowerInvariant()
$env:FORGE_DATA_DIR = ".\.local\forge-data"
java -jar desktop-api\target\forge-desktop-api-0.1.0-SNAPSHOT.jar
```
- API слухає лише `127.0.0.1`, порт вибирається автоматично (`FORGE_API_PORT=0`); у стандартному виводі з'являється рядок
  `FORGE_API_READY port=<n>`, а при помилці старту — `FORGE_API_FAILED reason=<text>` і код виходу 1.
- Кожен запит має містити заголовок `X-Forge-Token`. Без `FORGE_API_TOKEN` API генерує токен і друкує `FORGE_DEV_TOKEN=…`.
- Дані (`catalog.json`, `builds/`, `prices-user.csv`) зберігаються в `FORGE_DATA_DIR` (за замовчуванням `~/.forge`).
- Перший запуск створює каталог із демонстраційних даних `data/samples` (позначені `[DEMO]`, непідтверджені).
- Курсова версія не робить вихідних мережевих викликів.

Контракт API: [docs/api/CONTRACT.md](api/CONTRACT.md), схема [docs/api/openapi.json](api/openapi.json). Діаграми класів: [docs/UML.md](UML.md).

Приклад запиту (в іншому вікні терміналу, де змінну `FORGE_API_TOKEN` теж експортовано тим самим значенням):
```bash
read -r -p "Порт із FORGE_API_READY: " FORGE_PORT
curl --fail --show-error -H "X-Forge-Token: $FORGE_API_TOKEN" "http://127.0.0.1:$FORGE_PORT/api/v1/health"
```

## Інтерфейс (Electron)
Після злиття PR #10 і #21: `cd desktop && npm ci && npm run typecheck && npx vitest run && npm run build`.
Перевірка зв'язки Electron ↔ Java без вікна: `FORGE_JAVA=<шлях до java> FORGE_API_JAR=<jar> npx electron . --forge-smoke-test --forge-smoke-java`.

## Пакування для Windows (portable-архів)
Після злиття PR #23:
```bash
packaging/build-portable.sh 0.1-preview
```
Скрипт збирає API і UI з тестами, завантажує JRE Temurin 21 і Electron для Windows з перевіркою SHA-256 (кеш у
`packaging/.cache`), збирає `packaging/out/FORGE-<версія>-win-x64/` і архів `.zip` (≈ 220 МБ) та друкує його SHA-256.
Артефакти не комітяться. Інсталятор відсутній (portable-варіант за PRD v1.2, FR01); на чистій Windows збірку має перевірити
незалежний тестувальник.

## Структура репозиторію
`core/` — предметна область, правила, пошук, ціни, гайди (без залежності від UI і мережі); `desktop-api/` — локальний
Spring Boot API; `data/` — демонстраційні дані та навчальний контент; `docs/` — вимоги, архітектура, контракт API, UML.
