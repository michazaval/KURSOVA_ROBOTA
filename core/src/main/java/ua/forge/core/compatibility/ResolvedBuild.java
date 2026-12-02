package ua.forge.core.compatibility;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.ComputerCase;
import ua.forge.core.domain.Cooler;
import ua.forge.core.domain.GraphicsCard;
import ua.forge.core.domain.Memory;
import ua.forge.core.domain.Motherboard;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.PowerSupply;
import ua.forge.core.domain.Processor;
import ua.forge.core.domain.Storage;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/** A build with its catalog references resolved to typed components. Missing references are kept for reporting. */
public final class ResolvedBuild {
    public record Item<T extends Component>(T component, int quantity) {
    }

    private final List<Item<Component>> items;
    private final List<String> missingIds;

    private ResolvedBuild(List<Item<Component>> items, List<String> missingIds) {
        this.items = List.copyOf(items);
        this.missingIds = List.copyOf(missingIds);
    }

    public static ResolvedBuild resolve(PCBuild build, CatalogRepository catalog) {
        List<Item<Component>> items = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        for (BuildEntry entry : build.getEntries()) {
            Optional<Component> component = catalog.findById(entry.componentId());
            if (component.isPresent() && component.get().category() == entry.category()) {
                items.add(new Item<>(component.get(), entry.quantity()));
            } else {
                missing.add(entry.componentId());
            }
        }
        return new ResolvedBuild(items, missing);
    }

    /** For tests and what-if checks without a repository. */
    public static ResolvedBuild of(List<Item<Component>> items) {
        return new ResolvedBuild(items, List.of());
    }

    public List<Item<Component>> items() { return items; }

    public List<String> missingIds() { return missingIds; }

    public Optional<Processor> cpu() { return single(Processor.class); }
    public Optional<Motherboard> motherboard() { return single(Motherboard.class); }
    public Optional<PowerSupply> psu() { return single(PowerSupply.class); }
    public Optional<ComputerCase> computerCase() { return single(ComputerCase.class); }
    public Optional<Cooler> cooler() { return single(Cooler.class); }
    public List<Item<Memory>> memory() { return all(Memory.class); }
    public List<Item<GraphicsCard>> gpus() { return all(GraphicsCard.class); }
    public List<Item<Storage>> storage() { return all(Storage.class); }

    public boolean has(ComponentCategory category) {
        return items.stream().anyMatch(i -> i.component().category() == category);
    }

    private <T extends Component> Optional<T> single(Class<T> type) {
        return items.stream().map(Item::component).filter(type::isInstance).map(type::cast).findFirst();
    }

    private <T extends Component> List<Item<T>> all(Class<T> type) {
        return items.stream().filter(i -> type.isInstance(i.component()))
                .map(i -> new Item<>(type.cast(i.component()), i.quantity())).toList();
    }
}
