import { getInfo } from 'discord-hybrid-sharding';

export interface ClusterInfo {
    /** This cluster's id, starting at 0. */
    id: number;
    /** How many clusters the manager runs. */
    count: number;
    /** The shard ids this cluster connects. */
    shards: number[];
    /** How many shards the whole bot has. */
    totalShards: number;
}

/** Describes the cluster this process runs, or `null` when no cluster manager started it. */
export function clusterInfo(): ClusterInfo | null {
    const mode = process.env.CLUSTER_MANAGER_MODE;
    if (mode === undefined) return null;
    if (mode !== 'process') {
        // Worker threads never receive SIGTERM, so seedcord couldn't shut down cleanly in one.
        throw new Error(`Cluster mode "${mode}" isn't supported. Start the cluster manager with mode "process".`);
    }

    const info = getInfo();
    return {
        id: info.CLUSTER,
        count: info.CLUSTER_COUNT,
        shards: info.SHARD_LIST,
        totalShards: info.TOTAL_SHARDS
    };
}

/**
 * The discord.js options that make the client connect only this cluster's shards. Spread it into
 * `bot.clientOptions`. It's empty when no cluster manager started the process.
 */
export function shardOptions(): { shards?: number[]; shardCount?: number } {
    const info = clusterInfo();
    return info ? { shards: info.shards, shardCount: info.totalShards } : {};
}
