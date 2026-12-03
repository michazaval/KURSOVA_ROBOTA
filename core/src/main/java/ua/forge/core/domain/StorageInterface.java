package ua.forge.core.domain;

/** Physical/electrical storage attachment. Determines which motherboard resource a drive consumes. */
public enum StorageInterface {
    NVME_M2(true),
    SATA_M2(true),
    SATA_25(false),
    SATA_35(false);

    private final boolean m2Slot;

    StorageInterface(boolean m2Slot) {
        this.m2Slot = m2Slot;
    }

    /** True when the drive occupies an M.2 slot; false when it occupies a SATA port. */
    public boolean usesM2Slot() {
        return m2Slot;
    }
}
