package ua.forge.core.price;

import ua.forge.core.persistence.AtomicFiles;
import ua.forge.core.persistence.DataFormatException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.function.Predicate;

/**
 * Local price book (PRD FR10): the shipped price file plus user-imported rows. Rows are keyed by
 * (componentId, seller); within a key the row with the latest {@code observedAt} wins and an import replaces an
 * equally dated or older row. User rows are persisted as a canonical CSV next to the catalog; a rejected import
 * changes neither memory nor file.
 */
public final class LocalPriceStore implements PriceBook {
    private final Path userFile;
    private final Map<String, LocalPrice> shipped;
    private volatile Map<String, LocalPrice> user;
    private final java.time.Clock clock;
    private final String recoveryNote;

    private LocalPriceStore(Path userFile, Map<String, LocalPrice> shipped, Map<String, LocalPrice> user,
                            java.time.Clock clock, String recoveryNote) {
        this.userFile = userFile;
        this.shipped = shipped;
        this.user = user;
        this.clock = clock;
        this.recoveryNote = recoveryNote;
    }

    /**
     * @param shippedCsv the curated price file bundled with the release, or empty when none ships (zero price records)
     * @param userFile   persisted user imports; created on first import
     */
    public static LocalPriceStore open(Optional<byte[]> shippedCsv, Path userFile) {
        return open(shippedCsv, userFile, java.time.Clock.systemUTC());
    }

    /**
     * A damaged user price file never stops the application: it is moved aside as {@code .corrupt-<ts>}, the
     * {@code .bak} copy is used when valid (otherwise no user prices), and {@link #recoveryNote()} says so.
     * A damaged shipped file is a packaging defect and still fails fast.
     */
    public static LocalPriceStore open(Optional<byte[]> shippedCsv, Path userFile, java.time.Clock clock) {
        Map<String, LocalPrice> shipped = shippedCsv.map(b -> index(PriceCsv.parseStored(b, true))).orElseGet(Map::of);
        Map<String, LocalPrice> user = Map.of();
        String note = null;
        if (Files.exists(userFile)) {
            try {
                user = index(PriceCsv.parseStored(read(userFile), false));
            } catch (DataFormatException primary) {
                Path backup = AtomicFiles.backupOf(userFile);
                Path quarantine = userFile.resolveSibling(userFile.getFileName() + ".corrupt-" + clock.millis());
                try {
                    Files.move(userFile, quarantine, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                } catch (java.io.IOException e) {
                    throw new ua.forge.core.persistence.StorageException("cannot quarantine " + userFile, e);
                }
                String source = "no user prices";
                if (Files.exists(backup)) {
                    try {
                        user = index(PriceCsv.parseStored(read(backup), false));
                        source = "the last backup";
                    } catch (DataFormatException ignored) {
                        // backup is damaged as well: continue without user prices
                    }
                }
                note = "Price file was corrupted (" + primary.getMessage() + "); restored from " + source
                        + ", original kept as " + quarantine.getFileName();
                if (!user.isEmpty()) {
                    AtomicFiles.write(userFile, PriceCsv.write(new ArrayList<>(user.values())), false);
                }
            }
        }
        return new LocalPriceStore(userFile, shipped, user, clock, note);
    }

    /** In-memory store for tests and tools. */
    public static LocalPriceStore inMemory(List<LocalPrice> prices) {
        return new LocalPriceStore(null, index(prices), Map.of(), java.time.Clock.systemUTC(), null);
    }

    /** Non-empty when startup had to recover the user price file; the UI should tell the user. */
    public Optional<String> recoveryNote() {
        return Optional.ofNullable(recoveryNote);
    }

    @Override
    public List<LocalPrice> localPrices(String componentId) {
        Map<String, LocalPrice> merged = new HashMap<>();
        for (Map<String, LocalPrice> source : List.of(shipped, user)) {
            source.values().stream().filter(p -> p.componentId().equals(componentId))
                    .forEach(p -> merged.merge(p.seller(), p, LocalPriceStore::newer));
        }
        return merged.values().stream().sorted(java.util.Comparator.comparing(LocalPrice::seller)).toList();
    }

    /** Ids of every component that has at least one local price. */
    public List<String> pricedComponentIds() {
        List<String> ids = new ArrayList<>();
        Map<String, Boolean> seen = new TreeMap<>();
        shipped.values().forEach(p -> seen.put(p.componentId(), true));
        user.values().forEach(p -> seen.put(p.componentId(), true));
        ids.addAll(seen.keySet());
        return Collections.unmodifiableList(ids);
    }

    public int rowCount() {
        Map<String, LocalPrice> merged = new HashMap<>(shipped);
        user.forEach((k, v) -> merged.merge(k, v, LocalPriceStore::newer));
        return merged.size();
    }

    /**
     * Validates and merges a user CSV atomically.
     *
     * @return number of rows imported
     * @throws DataFormatException on any invalid row; prior prices stay intact
     */
    public synchronized int importCsv(byte[] csv, Predicate<String> knownComponentId) {
        List<LocalPrice> rows = PriceCsv.parse(csv, knownComponentId, false, java.time.LocalDate.now(clock));
        Map<String, LocalPrice> next = new HashMap<>(user);
        for (LocalPrice row : rows) {
            next.merge(key(row), row, (old, incoming) -> incoming.observedAt().isBefore(old.observedAt()) ? old : incoming);
        }
        // The persisted file must stay loadable by this very store: enforce the file limits on the MERGED result.
        if (next.size() > PriceCsv.MAX_ROWS) {
            throw new DataFormatException("stored user prices would exceed " + PriceCsv.MAX_ROWS + " rows");
        }
        byte[] serialized = PriceCsv.write(new ArrayList<>(next.values()));
        if (serialized.length > PriceCsv.MAX_BYTES) {
            throw new DataFormatException("stored user prices would exceed " + PriceCsv.MAX_BYTES + " bytes");
        }
        if (userFile != null) {
            AtomicFiles.write(userFile, serialized, true);
        }
        this.user = Map.copyOf(next);
        return rows.size();
    }

    private static LocalPrice newer(LocalPrice a, LocalPrice b) {
        return b.observedAt().isBefore(a.observedAt()) ? a : b; // later or equal observedAt wins, user rows are merged last
    }

    private static Map<String, LocalPrice> index(List<LocalPrice> rows) {
        Map<String, LocalPrice> map = new HashMap<>();
        rows.forEach(r -> map.merge(key(r), r, LocalPriceStore::newer));
        return Map.copyOf(map);
    }

    private static String key(LocalPrice p) {
        return p.componentId() + "\u0000" + p.seller();
    }

    private static byte[] read(Path path) {
        try {
            return Files.readAllBytes(path);
        } catch (java.io.IOException e) {
            throw new ua.forge.core.persistence.StorageException("cannot read " + path, e);
        }
    }
}
