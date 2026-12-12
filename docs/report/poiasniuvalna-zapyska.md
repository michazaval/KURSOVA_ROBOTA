# Пояснювальна записка (чернетка)

**Тема:** «Конфігуратор персонального комп’ютера з перевіркою сумісності комплектуючих»
**Проєкт:** FORGE — PC Building Studio
**Виконавець:** [заповнити: ПІБ, група] · **Керівник:** [заповнити] · **Рік:** 2026

> Це чернетка. Фрагменти коду вирізано з файлів репозиторію (шлях — у коментарі `source` перед блоком; спільний відступ
> прибрано). Стан функцій і числа тестів — для гілки `develop`, коміт `2c39819`, 04.12.2026; те, чого там немає, прямо
> позначено. Точну тему й вимоги до оформлення має підтвердити викладач
> (docs/ACADEMIC.md).

## Вступ і предметна область

Під час самостійного складання персонального комп’ютера користувач мусить поєднати компоненти з багатьма взаємними обмеженнями:
сокет процесора й плати, покоління та кількість модулів пам’яті, форм-фактор плати й корпусу, довжину відеокарти, висоту кулера
чи розмір радіатора, потужність і роз’єми блока живлення, кількість слотів M.2 і портів SATA. Помилка означає зайві витрати або
комп’ютер, який не запускається. Додаткова складність — неповні дані: якщо характеристика невідома, чесна система не повинна
стверджувати, що все сумісне.

**Мета роботи** — застосунок-конфігуратор, який:
- зберігає каталог компонентів і збірки користувача у файлах;
- шукає компоненти за кількома критеріями;
- перевіряє сумісність і пояснює результат українською;
- допомагає новачкові підібрати збірку під призначення й бюджет;
- працює повністю офлайн.

## Вимоги

Вимоги зафіксовано в [PRD](../PRD.md) (версія 1.2). Основні функціональні вимоги курсової версії:

| № | Вимога | Стан у `develop` на `2c39819` |
|---|---|---|
| FR01 | Запуск на Windows без IDE | Є скрипти portable-архіву та NSIS-інсталятора (PR #39); на чистій Windows не перевірено |
| FR02 | Каталог 8 категорій, CRUD/імпорт із перевіркою | CRUD та імпорт у ядрі й API; редактор каталогу з імпортом і експортом JSON в інтерфейсі (PR #43); каталог із 61 реального компонента з посиланнями на джерела (PR #37) |
| FR03 | Пошук за текстом, фільтрами, діапазонами, «лише сумісні» | Реалізовано |
| FR04 | Збірки: створення, редагування, копіювання, JSON | Реалізовано |
| FR05 | ООП-ієрархія та поліморфні правила, «невідомо» | Реалізовано |
| FR06–FR07 | Два інтерфейси та 3D | Реалізовано в `desktop/` (PR #10); на Windows не перевірено |
| FR08 | Режими новачка й експерта, гайди | Гайди та глосарій у Java; в інтерфейсі є гайд для новачка (PR #10); екрани гайдів з API та пошук у глосарії — PR #47 (ще не злитий) |
| FR09 | Підбір за бюджетом | Реалізовано, зокрема виправлення вибору процесора (PR #49) |
| FR10 | Локальні ціни: файл, CSV, ручні | Реалізовано, зокрема бюджет і ручні ціни в інтерфейсі (PR #38); файл реальних цін — у стеку PR (ще не злитий) |

Нефункціональні вимоги: офлайн-робота, відсутність секретів у репозиторії, нульовий бюджет, перевірка зовнішніх даних,
доступність інтерфейсу. Бонуси поза курсовою версією: живі ціни магазинів (B1) і сервер із ШІ-помічником (B2).

## Проєктування (UML)

Архітектура: модуль `core` (предметна область без залежності від інтерфейсу та мережі), модуль `desktop-api` (локальний
Spring Boot API лише на `127.0.0.1`) і настільний інтерфейс (Electron + React, тека `desktop/`). Три діаграми класів нижче скопійовано з [docs/UML.md](../UML.md); тест `UmlConsistencyTest` звіряє з кодом саме той
файл. Там є й четверта діаграма — контракт мережі для відкладеного бонусу B2.

### Діаграма 1. Предметна область: ієрархія компонентів і збірка

```mermaid
classDiagram
    class Component {
        <<abstract>>
        +getId() String
        +getName() String
        +getManufacturer() String
        +getVerification() Verification
        +category() ComponentCategory
        +estimatedPowerDrawW() OptionalInt
        +specs() Map
    }
    class Processor
    class Motherboard
    class Memory
    class GraphicsCard
    class Storage
    class PowerSupply
    class ComputerCase
    class Cooler
    class Verification {
        <<enumeration>>
    }
    class ComponentCategory {
        <<enumeration>>
    }
    Component <|-- Processor
    Component <|-- Motherboard
    Component <|-- Memory
    Component <|-- GraphicsCard
    Component <|-- Storage
    Component <|-- PowerSupply
    Component <|-- ComputerCase
    Component <|-- Cooler
    Component --> Verification
    Component --> ComponentCategory
    class PCBuild {
        +add(Component, int, Instant) void
        +setQuantity(String, int, Instant) void
        +remove(String, Instant) boolean
        +duplicate(String, String, Instant) PCBuild
        +setManualPrice(String, ManualPrice, Instant) void
        +requireRevision(long) void
        +getRevision() long
    }
    class BuildEntry
    class ManualPrice
    PCBuild "1" *-- "0..*" BuildEntry
    PCBuild "1" *-- "0..*" ManualPrice
    BuildEntry --> ComponentCategory
    BuildEntry ..> Component : componentId
```

### Діаграма 2. Правила сумісності (патерн «Стратегія»)

```mermaid
classDiagram
    class CompatibilityRule {
        <<interface>>
        +id() String
        +evaluate(ResolvedBuild) RuleResult
    }
    class SocketRule
    class BiosRule
    class MemoryRule
    class FormFactorRule
    class PsuFormFactorRule
    class GpuClearanceRule
    class CoolerRule
    class StorageRule
    class PowerRule
    class PsuConnectorRule
    class DisplayOutputRule
    CompatibilityRule <|.. SocketRule
    CompatibilityRule <|.. BiosRule
    CompatibilityRule <|.. MemoryRule
    CompatibilityRule <|.. FormFactorRule
    CompatibilityRule <|.. PsuFormFactorRule
    CompatibilityRule <|.. GpuClearanceRule
    CompatibilityRule <|.. CoolerRule
    CompatibilityRule <|.. StorageRule
    CompatibilityRule <|.. PowerRule
    CompatibilityRule <|.. PsuConnectorRule
    CompatibilityRule <|.. DisplayOutputRule
    class CompatibilityEngine {
        +withDefaultRules() CompatibilityEngine
        +rules() List
        +check(ResolvedBuild) CompatibilityReport
    }
    class ResolvedBuild {
        +resolve(PCBuild, CatalogRepository) ResolvedBuild
        +cpu() Optional
        +motherboard() Optional
        +gpus() List
    }
    class RuleResult
    class CompatibilityReport {
        +verifiedCompatible() boolean
    }
    class CompatibilityStatus {
        <<enumeration>>
    }
    CompatibilityEngine "1" o-- "1..*" CompatibilityRule
    CompatibilityEngine --> ResolvedBuild
    CompatibilityEngine --> CompatibilityReport
    CompatibilityReport "1" *-- "0..*" RuleResult
    RuleResult --> CompatibilityStatus
    CompatibilityRule --> RuleResult
```

### Діаграма 3. Збереження, ціни, пошук і рекомендації

```mermaid
classDiagram
    class CatalogRepository {
        <<interface>>
        +findAll() List
        +findById(String) Optional
        +add(Component) void
        +update(Component) void
        +delete(String) boolean
        +importAll(Collection, ImportMode) int
    }
    class InMemoryCatalog
    class JsonCatalogRepository
    class BuildRepository {
        <<interface>>
        +findAll() List
        +findById(String) Optional
        +save(PCBuild) void
        +delete(String) boolean
    }
    class JsonBuildRepository
    class JsonCodec
    CatalogRepository <|.. InMemoryCatalog
    InMemoryCatalog <|-- JsonCatalogRepository
    BuildRepository <|.. JsonBuildRepository
    JsonCatalogRepository --> JsonCodec
    JsonBuildRepository --> JsonCodec
    CatalogRepository "1" o-- "0..*" Component
    BuildRepository o-- PCBuild

    class PriceBook {
        <<interface>>
        +localPrices(String) List
    }
    class LocalPriceStore {
        +importCsv(byte[], Predicate) int
        +rowCount() int
    }
    class LocalPrice
    class ResolvedPrice
    class PriceSource {
        <<enumeration>>
    }
    class AtomicFiles
    class PriceResolver {
        +resolve(String, ManualPrice) Optional
    }
    class BudgetEvaluator {
        +evaluate(PCBuild, BigDecimal) BudgetEvaluation
    }
    class BudgetEvaluation
    PriceBook <|.. LocalPriceStore
    LocalPriceStore "1" *-- "0..*" LocalPrice
    PriceResolver --> PriceBook
    PriceResolver --> ResolvedPrice
    ResolvedPrice --> PriceSource
    JsonCatalogRepository --> AtomicFiles
    JsonBuildRepository --> AtomicFiles
    LocalPriceStore --> AtomicFiles
    BudgetEvaluator --> PriceResolver
    BudgetEvaluator --> BudgetEvaluation

    class SearchService {
        +search(SearchQuery, PCBuild) SearchResult
        +causesConflict(PCBuild, Component) boolean
    }
    class RecommendationStrategy {
        <<interface>>
        +recommend(RecommendationRequest, PriceBook) RecommendationResult
    }
    class CompatibleFirstStrategy
    RecommendationStrategy <|.. CompatibleFirstStrategy
    SearchService --> CatalogRepository
    SearchService --> CompatibilityEngine
    CompatibleFirstStrategy --> SearchService
    CompatibleFirstStrategy --> CompatibilityEngine
    CompatibleFirstStrategy --> BudgetEvaluator
```

Технології: Java 21, Maven, Spring Boot 4.2, Jackson 3, JUnit 6 (бекенд); Electron 45, React 19, TypeScript 5.9, Three.js, Vite 6,
Vitest 3 (інтерфейс).

## Реалізація на Java

### Ієрархія компонентів: успадкування, абстракція, інкапсуляція

`Component` — абстрактний запечатаний (sealed) клас; вісім підкласів відповідають вісьмом категоріям. Об’єкти незмінні, кожен
конструктор перевіряє свої поля, а відсутнє значення (`null`) означає «невідомо».

<!-- source: core/src/main/java/ua/forge/core/domain/Component.java -->
```java
public abstract sealed class Component
        permits Processor, Motherboard, Memory, GraphicsCard, Storage, PowerSupply, ComputerCase, Cooler {

    private final String id;
    private final String name;
    private final String manufacturer;
    private final String mpn;
    private final Verification verification;
    private final String sourceUrl;

    protected Component(String id, String name, String manufacturer, String mpn,
                        Verification verification, String sourceUrl) {
        this.id = Checks.id(id, "id");
        this.name = Checks.text(name, "name", 160);
        this.manufacturer = Checks.text(manufacturer, "manufacturer", 80);
        this.mpn = Checks.optionalText(mpn, "mpn", 80);
        this.verification = verification == null ? Verification.UNVERIFIED : verification;
        this.sourceUrl = Checks.httpsUrl(sourceUrl, "sourceUrl");
        if (this.verification == Verification.VERIFIED && this.sourceUrl == null) {
            throw new ValidationException("VERIFIED component " + id + " requires sourceUrl");
        }
    }

    /** Категорія визначається конкретним типом, тому не може йому суперечити. */
    @JsonIgnore
    public abstract ComponentCategory category();

    /**
     * Оцінка тривалого споживання у ватах для правила живлення; порожньо, якщо невідомо. Кожен підклас
     * рахує її по-своєму (поліморфізм). Це оцінка, а не вимірювання.
     */
    @JsonIgnore
    public abstract OptionalInt estimatedPowerDrawW();

    /**
     * Характеристики для пошуку, фільтрів і показу; невідомі пропускаються. «Шаблонний метод»: спільна частина тут,
     * а характеристики категорії додає {@link #putSpecs(Map)} підкласу.
     */
    @JsonIgnore
    public final Map<String, Object> specs() {
        Map<String, Object> specs = new LinkedHashMap<>();
        specs.put("manufacturer", manufacturer);
        putSpecs(specs);
        specs.values().removeIf(Objects::isNull);
        return specs;
    }

    protected abstract void putSpecs(Map<String, Object> specs);
```

Поліморфізм видно на оцінці споживання: кожен підклас рахує її по-своєму. Процесор бере ліміт потужності, якщо він відомий,
інакше TDP, і не видає невідоме за нуль:

<!-- source: core/src/main/java/ua/forge/core/domain/Processor.java -->
```java
/**
 * Ліміт потужності процесора (package power, PPT/PL2) від виробника, якщо відомий, інакше номінальний TDP,
 * який може бути значно нижчим за реальне тривале споживання. Яке значення взято, повідомляє
 * {@link #powerEstimateBasis()}.
 */
@Override
public OptionalInt estimatedPowerDrawW() {
    if (maxPowerW != null) {
        return OptionalInt.of(maxPowerW);
    }
    return tdpW == null ? OptionalInt.empty() : OptionalInt.of(tdpW);
}
```

### Правила сумісності: інтерфейс і поліморфні реалізації

<!-- source: core/src/main/java/ua/forge/core/compatibility/CompatibilityRule.java -->
```java
/**
 * Одна перевірка сумісності, жорстка чи рекомендаційна («Стратегія»). Реалізації не мають стану і, якщо бракує
 * потрібного факту, повертають {@link CompatibilityStatus#UNKNOWN}, а не PASS.
 */
public interface CompatibilityRule {
    /** Сталий ідентифікатор правила, наприклад для посилань із гайдів. */
    String id();

    /** Перевіряє збірку й повертає статус, пояснення, задіяні компоненти та порівняні значення. */
    RuleResult evaluate(ResolvedBuild build);
}
```

Реалізацій одинадцять: сокет, BIOS, пам’ять, форм-фактор плати, форм-фактор блока живлення, довжина відеокарти, кулер,
накопичувачі, потужність, роз’єми живлення, вивід зображення. Приклад — правило сокета:

<!-- source: core/src/main/java/ua/forge/core/compatibility/SocketRule.java -->
```java
public RuleResult evaluate(ResolvedBuild build) {
    Optional<Processor> cpu = build.cpu();
    Optional<Motherboard> board = build.motherboard();
    if (cpu.isEmpty() || board.isEmpty()) {
        return RuleResult.notApplicable(ID, "Потрібні процесор і материнська плата.");
    }
    String cpuSocket = cpu.get().getSocket();
    String boardSocket = board.get().getSocket();
    List<String> ids = List.of(cpu.get().getId(), board.get().getId());
    if (cpuSocket == null || boardSocket == null) {
        return result(ID, UNKNOWN, "Сокет процесора або плати невідомий — сумісність не підтверджено.", ids,
                "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
    }
    if (!cpuSocket.equals(boardSocket)) {
        return result(ID, CONFLICT, "Процесор із сокетом " + cpuSocket + " не встановлюється в плату із сокетом "
                + boardSocket + ".", ids, "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
    }
    return result(ID, PASS, "Сокет " + cpuSocket + " збігається.", ids,
            "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
}
```

Рушій виконує всі правила однаково, не знаючи їхніх конкретних класів, і зводить результати до найгіршого статусу:

<!-- source: core/src/main/java/ua/forge/core/compatibility/CompatibilityEngine.java -->
```java
public CompatibilityReport check(ResolvedBuild build) {
    List<RuleResult> results = new ArrayList<>();
    if (!build.missingIds().isEmpty()) {
        results.add(new RuleResult(CATALOG_REFERENCE_RULE, UNKNOWN,
                "Компоненти відсутні в каталозі: " + String.join(", ", build.missingIds()),
                build.missingIds(), Map.of()));
    }
    for (CompatibilityRule rule : rules) {
        results.add(rule.evaluate(build));
    }
    CompatibilityStatus overall = NOT_APPLICABLE;
    for (RuleResult r : results) {
        overall = CompatibilityStatus.worst(overall, r.status());
    }
    List<ComponentCategory> missing = REQUIRED.stream().filter(c -> !build.has(c)).toList();
    List<String> unverified = build.items().stream().map(ResolvedBuild.Item::component)
            .filter(c -> c.getVerification() != Verification.VERIFIED).map(Component::getId).toList();
    Integer power = 0;
    for (ResolvedBuild.Item<Component> item : build.items()) {
        var draw = item.component().estimatedPowerDrawW();
        if (draw.isEmpty()) {
            power = null;
            break;
        }
        power += draw.getAsInt() * item.quantity();
    }
    return new CompatibilityReport(overall, missing.isEmpty(), missing, results, unverified,
            build.items().isEmpty() ? null : power);
}
```

Порядок статусів: `CONFLICT` > `UNKNOWN` > `WARNING` > `PASS` > `NOT_APPLICABLE`. `UNKNOWN` стоїть вище за попередження,
щоб брак даних ніколи не виглядав як перевірена сумісність.

### PCBuild: композиція

Збірка складається з посилань на компоненти каталогу з лімітами слотів; кожна зміна збільшує номер ревізії, тому застарілу
зміну (наприклад, пропозицію, підготовлену раніше) можна відхилити.

<!-- source: core/src/main/java/ua/forge/core/domain/PCBuild.java -->
```java
/**
 * Додає одиниці компонента. У категоріях з одним слотом (процесор, плата, блок живлення, корпус, охолодження)
 * наявний компонент замінюється; в інших кількість накопичується.
 */
public void add(Component component, int quantity, Instant now) {
    Objects.requireNonNull(component, "component");
    if (quantity < 1) {
        throw new ValidationException("quantity to add must be at least 1");
    }
    ComponentCategory category = component.category();
    if (BuildEntry.isSingleSlot(category)) {
        if (quantity != 1) {
            throw new ValidationException(category + " allows exactly one unit");
        }
        entries.stream().filter(e -> e.category() == category).map(BuildEntry::componentId).toList()
                .forEach(manualPrices::remove);
        entries.removeIf(e -> e.category() == category);
        entries.add(new BuildEntry(component.getId(), category, 1));
    } else {
        Optional<BuildEntry> existing = findEntry(component.getId());
        int newQuantity = existing.map(BuildEntry::quantity).orElse(0) + quantity;
        requireCategoryCapacity(category, newQuantity, component.getId());
        BuildEntry updated = new BuildEntry(component.getId(), category, newQuantity);
        existing.ifPresentOrElse(e -> entries.set(entries.indexOf(e), updated), () -> entries.add(updated));
    }
    touch(now);
}
```

### Ціни: роль PriceProvider

У PRD джерело цін називається `PriceProvider`; у коді цю роль виконує інтерфейс `PriceBook`. У курсовій версії є локальний
файл цін і ручні ціни; живий адаптер магазинів (B1) реалізував би той самий інтерфейс.

<!-- source: core/src/main/java/ua/forge/core/price/PriceBook.java -->
```java
/**
 * Джерело цін (у PRD — {@code PriceProvider}). У релізі є лише {@link #localPrices}. {@link #liveOffers} і
 * {@link #cachedOffers} — точки розширення бонусу B1 (живий адаптер і його кеш), в офлайн-релізі вони порожні.
 */
public interface PriceBook {
    /** Локальні ціни компонента з файлу та імпорту; порожній список — ціна невідома. */
    List<LocalPrice> localPrices(String componentId);

    default List<PriceOffer> liveOffers(String componentId) {
        return List.of();
    }

    default List<PriceOffer> cachedOffers(String componentId) {
        return List.of();
    }

    /** Жодних цін: чиста інсталяція без файлу цін. */
    PriceBook EMPTY = componentId -> List.of();
}
```

Пріоритет джерела ціни: жива пропозиція (лише B1) > введена вручну > локальний файл > кеш (B1) > невідомо.

<!-- source: core/src/main/java/ua/forge/core/price/PriceResolver.java -->
```java
public Optional<ResolvedPrice> resolve(String componentId, ManualPrice manual) {
    Optional<PriceOffer> live = PriceOffer.best(book.liveOffers(componentId));
    if (live.isPresent()) {
        return Optional.of(ResolvedPrice.of(live.get(), PriceSource.LIVE));
    }
    if (manual != null) {
        return Optional.of(ResolvedPrice.of(manual));
    }
    Optional<ResolvedPrice> local = book.localPrices(componentId).stream()
            .min(Comparator.comparing(LocalPrice::priceUah).thenComparing(LocalPrice::seller))
            .map(p -> ResolvedPrice.of(p, clock.instant()));
    if (local.isPresent()) {
        return local;
    }
    return PriceOffer.best(book.cachedOffers(componentId)).map(o -> ResolvedPrice.of(o, PriceSource.STALE));
}
```

## Збереження даних: JSON і CSV

- Каталог (`catalog.json`) і кожна збірка (`builds/<id>.json`) мають поле `schemaVersion`.
- Розбір суворий: невідомі поля, дублікати ключів, дробові числа замість цілих і рядки замість чисел відхиляються.
- Запис атомарний: тимчасовий файл у тій самій теці, `fsync`, перейменування; попередня версія лишається у `.bak`.
- Пошкоджений каталог відновлюється з резервної копії, а оригінал зберігається окремо; пошкоджений файл однієї збірки не заважає
  завантажити інші.
- Імпорт каталогу та CSV цін — «усе або нічого».

<!-- source: core/src/main/java/ua/forge/core/persistence/AtomicFiles.java -->
```java
public static void write(Path target, byte[] content, boolean keepBackup) {
    Path dir = target.toAbsolutePath().getParent();
    Path tmp = null;
    try {
        Files.createDirectories(dir);
        tmp = Files.createTempFile(dir, "." + target.getFileName(), ".tmp");
        try (FileChannel ch = FileChannel.open(tmp, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING)) {
            ByteBuffer buffer = ByteBuffer.wrap(content);
            while (buffer.hasRemaining()) {
                ch.write(buffer);
            }
            ch.force(true);
        }
        if (keepBackup && Files.exists(target)) {
            Path backup = backupOf(target);
            Files.copy(target, backup, StandardCopyOption.REPLACE_EXISTING);
            fsyncFile(backup);
        }
        try {
            Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        }
        tmp = null;
        fsyncDirectory(dir);
    } catch (IOException e) {
        throw new StorageException("cannot write " + target, e);
    } finally {
        if (tmp != null) {
            try {
                Files.deleteIfExists(tmp);
            } catch (IOException ignored) {
                // best effort cleanup; the original file is untouched
            }
        }
    }
}
```

Формат файлу цін: `componentId;priceUah;seller;url;observedAt`, кодування UTF-8, роздільник `;`, десятковий знак `.` або `,`.
Ціни старші за 30 днів позначаються як такі, що можуть бути неактуальними.

## Алгоритми

### Перевірка сумісності
Кожне правило незалежне та без стану: бере з розв’язаної збірки (`ResolvedBuild`) потрібні компоненти, порівнює факти й
повертає статус, пояснення, ідентифікатори задіяних деталей і самі порівняні значення. Правило потужності вважає конфліктом
споживання понад номінал блока, а навантаження понад 80 % — попередженням.

### Пошук
Фільтри за текстом (усі слова), категорією, числовими діапазонами й точними значеннями, сортування за будь-якою
характеристикою (невідомі — в кінці). Режим «лише сумісні» виконує перевірку «що буде, якщо додати» і порівнює її з базовою
збіркою, щоб уже наявний конфлікт між іншими деталями не ховав придатні варіанти:

<!-- source: core/src/main/java/ua/forge/core/search/SearchService.java -->
```java
boolean causesConflict(Component candidate) {
    ComponentCategory category = candidate.category();
    boolean singleSlot = BuildEntry.isSingleSlot(category);
    PCBuild contextBase = singleSlot ? without(build, category) : build;
    Set<String> before = contextBaseline.computeIfAbsent(category, c -> conflictingRules(contextBase));
    PCBuild inContext = contextBase.copy();
    try {
        if (inContext.findEntry(candidate.getId()).isEmpty()) {
            inContext.add(candidate, 1, Instant.EPOCH);
        }
    } catch (ValidationException slotLimitReached) {
        return true;
    }
    if (introducesConflict(inContext, before)) {
        return true;
    }
    if (singleSlot) {
        return false;
    }
    PCBuild isolatedBase = without(build, category);
    Set<String> isolatedBefore = isolatedBaseline.computeIfAbsent(category, c -> conflictingRules(isolatedBase));
    PCBuild isolated = isolatedBase.copy();
    isolated.add(candidate, 1, Instant.EPOCH);
    return introducesConflict(isolated, isolatedBefore);
}
```

### Підбір збірки за призначенням і бюджетом
Детермінований пошук у глибину з обмеженнями (до 5 альтернатив на категорію, до 4000 кроків): категорії заповнюються в порядку
складання; кандидати без конфліктів упорядковуються за статусом сумісності, потім за характеристиками призначення; якщо наступну
категорію заповнити неможливо, пошук повертається назад. Для ігрового й робочого призначень ще не обрані кулер чи відеокарта
спершу не впливають на вибір процесора; якщо повної збірки так не знайдено, пошук повторюється з урахуванням цих вердиктів.
З бюджетом спершу розглядаються лише деталі з відомою ціною;
деталі без ціни використовуються тільки тоді, коли повністю оціненої збірки немає. Результат бюджету: `FITS` (усі ціни відомі й
сума в межах), `OVER` (відомі ціни вже перевищують), інакше `UNKNOWN`; невідома ціна ніколи не вважається нулем.

<!-- source: core/src/main/java/ua/forge/core/recommendation/CompatibleFirstStrategy.java -->
```java
/**
 * GPU: always for gaming/workstation; for balanced only when the chosen CPU does not have known integrated
 * graphics. Cooler: skipped only when the chosen CPU is known to ship with a box cooler.
 */
private boolean needed(ComponentCategory category, Purpose purpose, PCBuild build) {
    Optional<Processor> cpu = ResolvedBuild.resolve(build, catalog).cpu();
    return switch (category) {
        case GPU -> purpose != Purpose.BALANCED
                || cpu.map(Processor::getIntegratedGraphics).orElse(null) != Boolean.TRUE;
        case COOLER -> cpu.map(Processor::getBoxCoolerIncluded).orElse(null) != Boolean.TRUE;
        default -> true;
    };
}
```

Відомі обмеження алгоритму: бюджет витрачається жадібно в порядку складання, тому результат — придатна, а не «найкраща в межах
бюджету» збірка.

### Пропозиції апгрейду

`upgrade/UpgradeAdvisor` (FR14, ядро й API) пропонує до трьох замін по одному компоненту за відомими цінами: порівнювані
характеристики не гіршають і хоча б одна зростає, кожна заміна повторно перевіряється рушієм сумісності, а відеокарти
порівнюються лише на одному графічному чипі. Це порівняння характеристик каталогу, а не вимірювання продуктивності; зміни
у збірку не вносяться.

## Інтерфейс користувача

Настільний інтерфейс (Electron 45 + React 19 + TypeScript + Three.js, тека `desktop/`) має два взаємопов’язані режими, які
перемикаються з верхньої панелі або комбінаціями `Alt+1` / `Alt+2`:
- **«Студія» (`StudioView`, стартовий екран):** інтерактивна 3D-сцена ПК (`ForgeViewport3D`) із п’ятьма ракурсами камери
  («Ізометрія», «Фронт», «Всередині», «GPU», «CPU»), перемикачами «Скло» / «Боковина» та **«Розбір»** (`Exploded View`), вибором вузла
  кліком у 3D, червоним підсвічуванням конфліктних слотів, інспектором компонента з переглядом продавців і полем «Ручна ціна (₴)»
  та приміткою «3D-геометрія орієнтовна» (FR07).
- **«Робоча область» (`WorkspaceView`):** таблиця каталогу за вісьмома категоріями, технічні фільтри категорій, прапорець
  «Приховати несумісні» (перевірка «що буде, якщо додати» через Java API), порівняння до 3 моделей, редактор каталогу
  («Додати компонент» та «Імпорт / Експорт каталогу» JSON, FR02), панель бюджету («Бюджет (₴)», «Імпорт CSV», FR09/FR10),
  компактне 3D-прев’ю та панель діагностики (`DiagnosticsPanel`: `PASS`, `WARNING`, `UNKNOWN`, `CONFLICT`).
- **Режими «Новачок» / «Експерт» і панель «Гід» (`BeginnerGuide`):** панель «Гід» викликає Java API
  `POST /api/v1/recommendations` за трьома сценаріями (`BALANCED`, `WORKSTATION`, `GAMING`) з опціональним бюджетом.

Зв’язок з Java і безпека: рендерер працює з `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` та політикою
CSP `connect-src 'self'` і бачить лише вузький міст `window.forgeBridge`. Головний процес Electron запускає локальний
`desktop-api` на `127.0.0.1` з одноразовим `X-Forge-Token` і проксує через IPC лише дозволені маршрути `/api/v1/*`; рендерер не
має прямого доступу ні до токена, ні до Node чи файлової системи.

Кадри нижче зроблено на Linux із production-збірки `develop` `697f1d1` в Electron та локальному Java API.
У цієї збірки 61 модель і 59 локальних цін.

![Робоча область з каталогом, технічними фільтрами, цінами та 3D-прев’ю](images/01-workspace.png)

![Діагностика Java Core та червоне підсвічування конфлікту ATX-плати з корпусом Micro-ATX](images/02-conflict.png)

![Режим «Розбір» у «Студії» з компонентами демонстраційної збірки](images/03-exploded.png)

![Панель «Гід» із перевіреним Java бюджетом 85 000 ₴ і сумою 79 074 ₴](images/04-guide.png)

Java-частина надає два гайди (10 кроків для новачка й 6 для експерта) та глосарій із 29 термінів. На знімку
`697f1d1` покрокові гайди та пошук у глосарії доступні в інтерфейсі через локальний API (PR #47).

## Тестування

Команда `mvn -B clean install` (коміт `2c39819`, JDK 21): **BUILD SUCCESS**; `core` — 197 тестів, з них 3 пропущено, 0 помилок;
`desktop-api` — 25 тестів, 0 помилок. Пропущені тести (`CuratedBudgetFlowTest`) потребують файлу цін,
якого не було на коміті `2c39819`.

Інтерфейс: Vitest на `2c39819` — 6 файлів, 47 тестів, усі пройшли. На тому ж коміті пройшли перевірка типів,
production-збірка та прихований smoke-тест Electron із зібраним Java-сервісом на Linux; на Windows не запускалося.
Таблиця нижче стосується лише Java-тестів на `2c39819`. На релізному зрізі `697f1d1` пройшли 200 тестів ядра, 27 тестів API, 88 тестів інтерфейсу та 2 сценарії Electron + Java на Linux.

| Модуль / набір тестів | Тестів |
|---|---:|
| CompatibilityRulesTest (правила: сумісні, проблемні та невідомі випадки) | 41 |
| ReviewRegressionTest (дефекти, знайдені на ревью) | 14 |
| CompatibilityEngineTest | 6 |
| LocalPriceTest + BudgetEvaluatorTest (ціни, бюджет) | 17 + 10 |
| RecommendationTest, RecommendationSearchTest, BudgetAwareRecommendationTest | 7 + 13 + 8 |
| UpgradeAdvisorTest (пропозиції апгрейду) | 14 |
| CuratedBudgetFlowTest (пропущені) | 3 |
| SearchServiceTest, CompatibleOnlyRegressionTest | 9 + 7 |
| DomainModelTest | 11 |
| JsonPersistenceTest, StrictJsonRegressionTest, SampleDataTest | 8 + 5 + 2 |
| CuratedDataTest, CuratedMotherboardTest (каталог) | 2 + 1 |
| HealthClassifierTest, GuideServiceTest, UmlConsistencyTest | 9 + 8 + 2 |
| DesktopApiIntegrationTest (HTTP) | 19 |
| ApiGuardFilterTest, NoOutboundNetworkTest, StdinWatchdogTest | 3 + 2 + 1 |

Серед перевірених сценаріїв: конфлікт AM5/LGA1700, невідомий BIOS → `UNKNOWN`, пошкоджений JSON і відновлення з копії,
відхилення некоректного CSV без зміни попередніх цін, випадки бюджету з PRD (a)–(g), відсутність вихідних мережевих викликів.

Процес якості: зміни проходили незалежне ревью з відтворенням дефектів і повторною перевіркою; знайдені так помилки (наприклад,
у фільтрі «лише сумісні») закріплено регресійними тестами. Версію surefire зафіксовано, бо старі версії на деяких
дистрибутивних Maven мовчки запускають нуль тестів JUnit.

## Висновки та обмеження

У результаті реалізовано Java-ядро конфігуратора з ієрархією компонентів, поліморфними правилами сумісності, пошуком,
збереженням у JSON/CSV, локальними цінами, підбором під бюджет, гайдами та локальним API.

Обмеження на зрізі `697f1d1`:
- поставлений CSV містить ціни для 59 із 61 моделі. Ціни двох моделей залишаються невідомими;
- знімки інтерфейсу й 3D зроблено на Linux. Перевірка на Windows очікується;
- збірку для Windows (portable-архів і експериментальний інсталятор) не перевірено на чистій Windows; код не підписано;
- рекомендація — евристика за характеристиками каталогу, а не вимірювання продуктивності.

Наступний етап (архітектурно передбачений, але не реалізований у курсовій версії): живі ціни з дозволених джерел (B1) і сервер
із ШІ-помічником через захищений тунель (B2); на зрізі `697f1d1` доступні панель пропозицій апгрейду (FR14, PR #59)
та оновлена 3D-сцена (PR #44).

## Додатки
- [Вимоги (PRD)](../PRD.md), [Архітектура](../ARCHITECTURE.md), [UML](../UML.md)
- [Збірка, тести, запуск](../BUILD.md), [Контракт API](../api/CONTRACT.md)
