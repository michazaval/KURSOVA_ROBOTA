package ua.forge.core.persistence;

import ua.forge.core.domain.PCBuild;

/** On-disk/exported build format. */
public record BuildDocument(int schemaVersion, PCBuild build) {
}
