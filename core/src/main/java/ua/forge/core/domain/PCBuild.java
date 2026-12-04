package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import ua.forge.core.price.ManualPrice;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.Objects;
import java.util.Optional;

/**
 * Збірка користувача: впорядкована композиція записів із лімітами слотів для кожної категорії. Зберігаються лише id
 * компонентів, тому редагування каталогу не переписує збережені збірки. Кожна зміна збільшує
 * {@link #getRevision()}, і застарілу зміну можна відхилити.
 */
@JsonPropertyOrder({"id", "name", "revision", "createdAt", "updatedAt", "entries", "manualPrices"})
public final class PCBuild {
    private final String id;
    private String name;
    private final Instant createdAt;
    private Instant updatedAt;
    private long revision;
    private final List<BuildEntry> entries;
    private final Map<String, ManualPrice> manualPrices;

    public PCBuild(String id, String name, Instant createdAt, Instant updatedAt, long revision,
                   List<BuildEntry> entries) {
        this(id, name, createdAt, updatedAt, revision, entries, null);
    }

    /** @param manualPrices ручні ціни за одиницю за id компонента; кожен ключ має бути записом цієї збірки */
    @JsonCreator
    public PCBuild(String id, String name, Instant createdAt, Instant updatedAt, long revision,
                   List<BuildEntry> entries, Map<String, ManualPrice> manualPrices) {
        this.id = Checks.id(id, "id");
        this.name = Checks.text(name, "name", 120);
        this.createdAt = Objects.requireNonNull(createdAt, "createdAt");
        this.updatedAt = updatedAt == null ? createdAt : updatedAt;
        if (revision < 0) {
            throw new ValidationException("revision must be >= 0");
        }
        this.revision = revision;
        this.entries = new ArrayList<>();
        if (entries != null) {
            for (BuildEntry entry : entries) {
                if (entry == null) {
                    throw new ValidationException("build entry must not be null");
                }
                if (findEntry(entry.componentId()).isPresent()) {
                    throw new ValidationException("duplicate component " + entry.componentId() + " in build " + id);
                }
                requireCategoryCapacity(entry.category(), entry.quantity(), null);
                this.entries.add(entry);
            }
        }
        this.manualPrices = new TreeMap<>();
        if (manualPrices != null) {
            manualPrices.forEach((componentId, price) -> {
                if (price == null || findEntry(componentId).isEmpty()) {
                    throw new ValidationException("manual price for " + componentId + " does not match a build entry");
                }
                this.manualPrices.put(componentId, price);
            });
        }
    }

    public static PCBuild create(String id, String name, Instant now) {
        return new PCBuild(id, name, now, now, 0, List.of(), null);
    }

    /** Зберігає введену користувачем ціну за одиницю (джерело «вручну», з часом введення). */
    public void setManualPrice(String componentId, ManualPrice price, Instant now) {
        if (findEntry(componentId).isEmpty()) {
            throw new ValidationException("component " + componentId + " is not in build " + id);
        }
        manualPrices.put(componentId, Objects.requireNonNull(price, "price"));
        touch(now);
    }

    public boolean clearManualPrice(String componentId, Instant now) {
        boolean removed = manualPrices.remove(componentId) != null;
        if (removed) {
            touch(now);
        }
        return removed;
    }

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

    /** Замінює компонент, зберігаючи категорію, кількість і місце запису. */
    public void replaceItem(String currentId, Component replacement, ManualPrice restoredPrice, Instant now) {
        BuildEntry current = findEntry(currentId)
                .orElseThrow(() -> new ValidationException("component " + currentId + " is not in build " + id));
        if (replacement.category() != current.category()) {
            throw new ValidationException("replacement must be in the same category");
        }
        if (findEntry(replacement.getId()).isPresent()) {
            throw new ValidationException("replacement must not already be in the build");
        }
        entries.set(entries.indexOf(current), new BuildEntry(replacement.getId(), current.category(), current.quantity()));
        manualPrices.remove(currentId);
        if (restoredPrice != null) {
            manualPrices.put(replacement.getId(), restoredPrice);
        }
        touch(now);
    }

    /** Задає кількість наявного запису; нуль видаляє його. */
    public void setQuantity(String componentId, int quantity, Instant now) {
        BuildEntry entry = findEntry(componentId)
                .orElseThrow(() -> new ValidationException("component " + componentId + " is not in build " + id));
        if (quantity < 0) {
            throw new ValidationException("quantity must not be negative");
        }
        if (quantity == entry.quantity()) {
            return; // no-op: do not bump the revision
        }
        if (quantity == 0) {
            entries.remove(entry);
            manualPrices.remove(componentId);
        } else {
            requireCategoryCapacity(entry.category(), quantity, componentId);
            entries.set(entries.indexOf(entry), entry.withQuantity(quantity));
        }
        touch(now);
    }

    /** Видаляє компонент разом із його ручною ціною; false, якщо його не було. */
    public boolean remove(String componentId, Instant now) {
        boolean removed = entries.removeIf(e -> e.componentId().equals(componentId));
        if (removed) {
            manualPrices.remove(componentId);
            touch(now);
        }
        return removed;
    }

    public void rename(String newName, Instant now) {
        this.name = Checks.text(newName, "name", 120);
        touch(now);
    }

    /** Копія з новим ідентифікатором; записи незмінні, тому їх безпечно використовувати спільно. */
    public PCBuild duplicate(String newId, String newName, Instant now) {
        return new PCBuild(newId, newName, now, now, 0, entries, manualPrices);
    }

    /** Незалежна копія з тим самим id і ревізією: змініть копію та збережіть, щоб не лишити зміну наполовину. */
    public PCBuild copy() {
        return new PCBuild(id, name, createdAt, updatedAt, revision, entries, manualPrices);
    }

    /** Відхиляє зміну, підготовлену для іншої ревізії цієї збірки. */
    public void requireRevision(long expectedRevision) {
        if (expectedRevision != revision) {
            throw new StaleBuildException(id, expectedRevision, revision);
        }
    }

    public Optional<BuildEntry> findEntry(String componentId) {
        return entries.stream().filter(e -> e.componentId().equals(componentId)).findFirst();
    }

    @JsonIgnore
    public List<BuildEntry> entriesOf(ComponentCategory category) {
        return entries.stream().filter(e -> e.category() == category).toList();
    }

    @JsonIgnore
    public boolean isEmpty() {
        return entries.isEmpty();
    }

    private void requireCategoryCapacity(ComponentCategory category, int quantityForId, String componentId) {
        int others = entries.stream()
                .filter(e -> e.category() == category && !e.componentId().equals(componentId))
                .mapToInt(BuildEntry::quantity).sum();
        int total = others + quantityForId;
        if (total > BuildEntry.maxQuantity(category)) {
            throw new ValidationException(category + " limit is " + BuildEntry.maxQuantity(category)
                    + " units per build, requested " + total);
        }
    }

    private void touch(Instant now) {
        this.updatedAt = Objects.requireNonNull(now, "now");
        this.revision++;
    }

    public String getId() { return id; }
    public String getName() { return name; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public long getRevision() { return revision; }
    public List<BuildEntry> getEntries() { return Collections.unmodifiableList(entries); }
    public Map<String, ManualPrice> getManualPrices() { return Collections.unmodifiableMap(manualPrices); }
}
