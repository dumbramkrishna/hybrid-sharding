/** What the manager tells a cluster during a reload. */
export type ManagerMessage =
    /** A replacement is starting, so remember which events you handle. */
    | { hybridSharding: 'watch' }
    /** The replacement failed. Carry on as before, even after `release`. */
    | { hybridSharding: 'unwatch' }
    /** The replacement is waiting. Stop taking events and say which ones you already handled. */
    | { hybridSharding: 'release' }
    /**
     * You're the replacement, and the old cluster has let go. Handle everything except these events and
     * those from before `since`, when the old cluster crashed. It can't say what it handled until then.
     */
    | { hybridSharding: 'go'; handled: string[]; since: number };

/** What a cluster tells the manager during a reload. */
export type ClusterMessage =
    /** This replacement has started and waits for `go`. */
    | { hybridSharding: 'standby' }
    | { hybridSharding: 'released'; handled: string[] };

/** Set for a process that starts as a replacement and has to wait for `go`. */
export const STANDBY_ENV = 'HYBRID_SHARDING_STANDBY';
/** Set for a cluster that restarts during a reload, so that it starts as if it got `watch`. */
export const WATCH_ENV = 'HYBRID_SHARDING_WATCH';
/** Counts the replacements of a cluster, so that it can use another port than the one it replaces. */
export const GENERATION_ENV = 'HYBRID_SHARDING_GENERATION';
