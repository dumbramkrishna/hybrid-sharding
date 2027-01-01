/** What the manager tells a cluster during a reload. */
export type ManagerMessage =
    /** A replacement is starting, so remember which events you handle. */
    | { hybridSharding: 'watch' }
    /** The replacement failed. Carry on as before. */
    | { hybridSharding: 'unwatch' }
    /** The replacement is waiting. Stop taking events and say which ones you already handled. */
    | { hybridSharding: 'release' }
    /** You're the replacement, and the old cluster has let go. Handle everything except these events. */
    | { hybridSharding: 'go'; handled: string[] };

/** What a cluster tells the manager during a reload. */
export type ClusterMessage =
    /** This replacement has started and waits for `go`. */
    | { hybridSharding: 'standby' }
    | { hybridSharding: 'released'; handled: string[] };

/** Set for a process that starts as a replacement and has to wait for `go`. */
export const STANDBY_ENV = 'HYBRID_SHARDING_STANDBY';
/** Counts the replacements of a cluster, so that it can use another port than the one it replaces. */
export const GENERATION_ENV = 'HYBRID_SHARDING_GENERATION';
