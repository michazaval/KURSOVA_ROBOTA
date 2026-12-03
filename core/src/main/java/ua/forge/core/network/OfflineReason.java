package ua.forge.core.network;

/**
 * Why the client is OFFLINE. PRD groups them for the UI as unreachable / invalid response / incompatible;
 * the fine-grained value is kept for logs and tests.
 */
public enum OfflineReason {
    NOT_CHECKED(Group.UNREACHABLE),
    UNREACHABLE(Group.UNREACHABLE),
    TIMEOUT(Group.UNREACHABLE),
    TLS_ERROR(Group.UNREACHABLE),
    REDIRECT(Group.INVALID_RESPONSE),
    HTTP_STATUS(Group.INVALID_RESPONSE),
    NOT_JSON(Group.INVALID_RESPONSE),
    INVALID_BODY(Group.INVALID_RESPONSE),
    WRONG_SERVICE(Group.INVALID_RESPONSE),
    INCOMPATIBLE(Group.INCOMPATIBLE);

    public enum Group { UNREACHABLE, INVALID_RESPONSE, INCOMPATIBLE }

    private final Group group;

    OfflineReason(Group group) {
        this.group = group;
    }

    public Group group() {
        return group;
    }
}
