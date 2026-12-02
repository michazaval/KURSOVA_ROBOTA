package ua.forge.core.price;

import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.DataFormatException;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;

/**
 * PRD FR10 price file: UTF-8 (BOM allowed), header row {@code componentId;priceUah;seller;url;observedAt}, {@code ;}
 * separator, {@code .} or {@code ,} decimal separator, ISO date. The whole file is rejected on the first invalid
 * row, with the line number in the message, so a bad import never changes prior prices.
 */
public final class PriceCsv {
    public static final String HEADER = "componentId;priceUah;seller;url;observedAt";
    public static final int MAX_BYTES = 4 * 1024 * 1024;
    public static final int MAX_ROWS = 20_000;

    private PriceCsv() {
    }

    /**
     * @param knownId     catalog membership check; null skips it (loading an already accepted file)
     * @param urlRequired true for the shipped file, false for user CSVs
     */
    public static List<LocalPrice> parse(byte[] bytes, Predicate<String> knownId, boolean urlRequired) {
        return parse(bytes, knownId, urlRequired, null);
    }

    /**
     * @param today reference date for NEW input: an {@code observedAt} later than {@code today + 1 day} (time-zone
     *              tolerance) is rejected, because under "latest observedAt wins" one future-dated typo would shadow
     *              real prices forever. {@code null} skips the check, as when loading already accepted files: a PC clock
     *              that runs behind must never turn valid stored data into errors.
     */
    public static List<LocalPrice> parse(byte[] bytes, Predicate<String> knownId, boolean urlRequired, LocalDate today) {
        return parse(bytes, knownId, urlRequired, today, false);
    }

    /**
     * Loads an already accepted file (shipped or persisted): no clock check, and a header-only file is valid and
     * means "zero price records" (PRD FR09 fresh install). Imports of new user input still reject an empty file.
     */
    public static List<LocalPrice> parseStored(byte[] bytes, boolean urlRequired) {
        return parse(bytes, null, urlRequired, null, true);
    }

    private static List<LocalPrice> parse(byte[] bytes, Predicate<String> knownId, boolean urlRequired, LocalDate today,
                                          boolean allowEmpty) {
        if (bytes == null || bytes.length == 0) {
            throw new DataFormatException("price file is empty"); // not even a header
        }
        if (bytes.length > MAX_BYTES) {
            throw new DataFormatException("price file exceeds " + MAX_BYTES + " bytes");
        }
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            throw new DataFormatException("price file is not valid UTF-8");
        }
        if (text.startsWith("﻿")) {
            text = text.substring(1);
        }
        String[] lines = text.split("\r\n|\n|\r", -1);
        if (!lines[0].strip().equals(HEADER)) {
            throw new DataFormatException("line 1: header must be exactly '" + HEADER + "' (separator ';')");
        }
        List<LocalPrice> rows = new ArrayList<>();
        for (int i = 1; i < lines.length; i++) {
            String line = lines[i];
            if (line.isBlank()) {
                continue;
            }
            if (rows.size() >= MAX_ROWS) {
                throw new DataFormatException("more than " + MAX_ROWS + " rows");
            }
            rows.add(row(i + 1, line, knownId, urlRequired, today));
        }
        if (rows.isEmpty() && !allowEmpty) {
            throw new DataFormatException("price file has no rows");
        }
        return rows;
    }

    private static LocalPrice row(int lineNo, String line, Predicate<String> knownId, boolean urlRequired, LocalDate today) {
        String[] cells = line.split(";", -1);
        if (cells.length != 5) {
            throw new DataFormatException("line " + lineNo + ": expected 5 columns separated by ';', found " + cells.length);
        }
        try {
            String id = cells[0].strip();
            if (knownId != null && !knownId.test(id)) {
                throw new DataFormatException("line " + lineNo + ": unknown componentId '" + id + "'");
            }
            if (urlRequired && cells[3].isBlank()) {
                throw new DataFormatException("line " + lineNo + ": url is required");
            }
            String number = cells[1].strip().replace(',', '.');
            if (!number.matches("\\d+(\\.\\d{1,2})?")) {
                throw new DataFormatException("line " + lineNo + ": priceUah must be a positive number with at most 2 decimals");
            }
            LocalDate date = LocalDate.parse(cells[4].strip());
            if (today != null && date.isAfter(today.plusDays(1))) {
                throw new DataFormatException("line " + lineNo + ": observedAt " + date + " is in the future");
            }
            return new LocalPrice(id, new BigDecimal(number), cells[2], cells[3].isBlank() ? null : cells[3].strip(), date);
        } catch (DateTimeParseException e) {
            throw new DataFormatException("line " + lineNo + ": observedAt must be an ISO date (YYYY-MM-DD)");
        } catch (ValidationException e) {
            throw new DataFormatException("line " + lineNo + ": " + e.getMessage());
        }
    }

    /** Canonical form: header, {@code ;} separator, {@code .} decimals, sorted for stable output. */
    public static byte[] write(List<LocalPrice> prices) {
        StringBuilder sb = new StringBuilder(HEADER).append('\n');
        prices.stream().sorted(java.util.Comparator.comparing(LocalPrice::componentId).thenComparing(LocalPrice::seller))
                .forEach(p -> sb.append(p.componentId()).append(';').append(p.priceUah().toPlainString()).append(';')
                        .append(p.seller()).append(';').append(p.url() == null ? "" : p.url()).append(';')
                        .append(p.observedAt()).append('\n'));
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }
}
