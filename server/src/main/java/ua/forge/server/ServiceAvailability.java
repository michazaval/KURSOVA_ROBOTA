package ua.forge.server;

/** Snapshot of real adapters. A health request never waits for a service probe. */
public interface ServiceAvailability {
    boolean marketReady();
    boolean assistantReady();
}
