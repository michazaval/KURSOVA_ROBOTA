# UML-діаграми FORGE (Java-ядро)

Діаграми написано мовою [Mermaid](https://mermaid.js.org/): GitHub відображає їх безпосередньо в цьому файлі.
Джерело істини — код у `core/src/main/java/ua/forge/core`. Тест `UmlConsistencyTest` перевіряє: кожен клас у діаграмах існує; зв'язки «успадковує/реалізує» відповідають коду;
зв'язки композиції, агрегації та залежності підтверджені полями, сигнатурами методів або використанням класу в коді;
вказані публічні методи існують з тими самими типами параметрів і результату (за простою назвою типу); кожне правило й підклас
`Component` є в діаграмах. Кратності та напрямок стрілок тест не перевіряє, статичні методи в діаграмах не позначено.
Синтаксис Mermaid тестом не перевіряється.
Ці діаграми описують лише Java-ядро (`core/`); шар `desktop-api` (контролери, `BuildService`, `ApiGuardFilter`) описано в
[CONTRACT.md](api/CONTRACT.md).

Позначення: `<|--` — успадкування, `<|..` — реалізація інтерфейсу, `*--` — композиція (частина не існує окремо від цілого),
`o--` — агрегація, `-->` — залежність/використання. Усі пояснення — українською.

## 1. Предметна область: ієрархія компонентів і збірка

Абстрактний (sealed) клас `Component` — неізмінний (immutable) корінь ієрархії: кожен підклас сам перевіряє свої типізовані поля
й має власну поведінку (`estimatedPowerDrawW`, `specs`). Невідоме значення характеристики зберігається як «порожнє» (`null`) і
ніколи не вважається сумісним. `PCBuild` — композиція посилань на компоненти каталогу з лімітами слотів і лічильником ревізій.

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

## 2. Правила сумісності (патерн «Стратегія»)

`CompatibilityRule` — інтерфейс: кожне правило незалежне й без стану. `CompatibilityEngine` виконує всі правила поліморфно та збирає
звіт: найгірший статус (`CONFLICT` > `UNKNOWN` > `WARNING` > `PASS` > `NOT_APPLICABLE`), пояснення українською, ідентифікатори
задіяних компонентів і порівняні значення. Відсутні дані ніколи не дають `PASS`.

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

Короткий опис правил: `SocketRule` — сокет процесора = сокет плати; `BiosRule` — підтримка процесора BIOS плати; `MemoryRule` — покоління, слоти й обсяг пам'яті; `FormFactorRule` — форм-фактор плати в корпусі; `PsuFormFactorRule` — форм-фактор блока в корпусі; `GpuClearanceRule` — довжина відеокарти в корпусі; `CoolerRule` — сокет, висота та радіатор кулера; `StorageRule` — слоти M.2 і порти SATA; `PowerRule` — оціночне споживання проти потужності блока; `PsuConnectorRule` — роз'єми живлення відеокарти; `DisplayOutputRule` — вивід зображення без відеокарти.

## 3. Збереження, ціни, пошук і рекомендації

Каталог і збірки зберігаються у версіонованому JSON з атомарним записом (тимчасовий файл → `fsync` → перейменування) і резервною
копією. Ціни беруться з `PriceBook` (у PRD цю роль названо `PriceProvider`): у курсовому релізі це локальний файл цін
(`LocalPriceStore`); живий магазинний адаптер — відкладений бонус B1 і реалізує той самий інтерфейс. `BudgetEvaluator` рахує
FITS/OVER/UNKNOWN лише за відомими цінами; `CompatibleFirstStrategy` будує детерміновану рекомендацію.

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

`SearchService` фільтрує каталог за текстом, діапазонами й точними значеннями; режим «лише сумісні» перевіряє, чи додавання
кандидата не створює нового конфлікту. `LocalPriceStore` вимагає суворого формату CSV і відхиляє файл повністю при першій помилці.

## 4. Контракт мережі (відкладений бонус B2, без мережевих викликів)

У курсовому релізі немає вихідних мережевих викликів. У ядрі залишено лише протестований, вільний від мережі контракт перевірки
стану віддаленого сервера за PRD («Connectivity validation»): `ServerHealth` — заморожений формат відповіді, `HealthClassifier` —
чиста функція, яка за HTTP-відповіддю визначає ONLINE або OFFLINE (і причину). Клієнт, що робить запити, лежить окремо в гілці
`feature/b2-network-client`.

```mermaid
classDiagram
    class ServerHealth
    class HealthClassifier {
        +classify(int, String, byte[], Instant) HealthClassification
        +transportFailure(OfflineReason, String) HealthClassification
    }
    class HealthClassification
    class NetworkMode {
        <<enumeration>>
    }
    class OfflineReason {
        <<enumeration>>
    }
    HealthClassifier --> HealthClassification
    HealthClassification --> NetworkMode
    HealthClassification --> OfflineReason
```
