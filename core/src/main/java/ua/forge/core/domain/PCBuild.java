package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * A user build: an ordered composition of catalog references with per-category slot limits.
 * The build stores ids only, so editing the catalog never silently rewrites saved builds.
 * Every mutation increments {@link #getRevision()} which lets callers reject stale changes.
 */
@JsonPropertyOrder({"id", "name", "revision", "createdAt", "updatedAt", "entries"})
public final class PCBuild {
    private final String id;
    private String name;
    private final Instant createdAt;
    private Instant updatedAt;
    private long revision;
    private final List<BuildEntry> entries;

    @JsonCreator
    public PCBuild(String id, String name, Instant createdAt, Instant updatedAt, long revision,
                   List<BuildEntry> entries) {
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
    }

    public static PCBuild create(String id, String name, Instant now) {
        return new PCBuild(id, name, now, now, 0, List.of());
    }

    /**
     * Adds units of a component. For single-slot categories (CPU, board, PSU, case, cooler) the
     * existing component of that category is replaced; for others the quantity is accumulated.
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

    /** Sets the quantity of an existing entry; zero removes it. */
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
        } else {
            requireCategoryCapacity(entry.category(), quantity, componentId);
            entries.set(entries.indexOf(entry), entry.withQuantity(quantity));
        }
        touch(now);
    }

    public boolean remove(String componentId, Instant now) {
        boolean removed = entries.removeIf(e -> e.componentId().equals(componentId));
        if (removed) {
            touch(now);
        }
        return removed;
    }

    public void rename(String newName, Instant now) {
        this.name = Checks.text(newName, "name", 120);
        touch(now);
    }

    /** Copy with a new identity; entries are value objects and are shared safely. */
    public PCBuild duplicate(String newId, String newName, Instant now) {
        return new PCBuild(newId, newName, now, now, 0, entries);
    }

    /** Independent copy with the same identity and revision; mutate the copy and save it to avoid half-applied edits. */
    public PCBuild copy() {
        return new PCBuild(id, name, createdAt, updatedAt, revision, entries);
    }

    /** Rejects a change prepared against another revision of this build. */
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
}
