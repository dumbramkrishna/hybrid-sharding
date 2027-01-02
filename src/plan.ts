export interface PlannedCluster {
    id: number;
    shards: number[];
}

/** Which clusters each machine runs. */
export interface Plan {
    totalShards: number;
    machines: PlannedCluster[][];
}

/** One machine's part of a plan. */
export interface Assignment {
    /** Tells this assignment from a later one of the same place. */
    key: string;
    place: number;
    plan: Plan;
}

/** What a machine sends first. `held` is what it already runs, when it only lost its connection. */
export interface Hello {
    name: string;
    held: Assignment | null;
}

export interface EvalRequest {
    script: string;
    /** The ids of the clusters to run it on, or null for all of them. */
    clusters: number[] | null;
    timeout?: number;
}

export interface EvalResult {
    cluster: number;
    value: unknown;
}

/** Splits shards into clusters, and the clusters as evenly as possible over machines. Neighbors stay together. */
export function makePlan(totalShards: number, shardsPerClusters: number, machines: number): Plan {
    const clusters = Array.from({ length: Math.ceil(totalShards / shardsPerClusters) }, (_, id) => ({
        id,
        shards: Array.from({ length: Math.min(shardsPerClusters, totalShards - id * shardsPerClusters) }, (_, n) => id * shardsPerClusters + n)
    }));
    if (clusters.length < machines)
        throw new Error(`${totalShards} shards make ${clusters.length} clusters, which is too few for ${machines} machines. Lower shardsPerClusters or machines.`);

    const first = (machine: number): number => Math.ceil((machine * clusters.length) / machines);
    return { totalShards, machines: Array.from({ length: machines }, (_, n) => clusters.slice(first(n), first(n + 1))) };
}
