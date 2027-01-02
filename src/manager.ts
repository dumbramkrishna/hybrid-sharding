import { ClusterManager } from 'discord-hybrid-sharding';

import { Machine } from './machine';
import { processOf, Reloader, stopAll } from './reload';

import type { BridgeConnection } from './machine';
import type { ReloadOptions } from './reload';
import type { ChildProcessOptions, ClusterManagerOptions } from 'discord-hybrid-sharding';
import type { ChildProcess } from 'node:child_process';

export type { BridgeConnection } from './machine';
export type { ReloadOptions } from './reload';

export interface CreateClusterManagerOptions
    extends Omit<ClusterManagerOptions, 'mode' | 'keepAlive' | 'clusterOptions'> {
    /** Options for the forked processes. */
    clusterOptions?: Partial<ChildProcessOptions>;
    /**
     * How long clusters get to shut down before they're killed, in milliseconds. Keep it above seedcord's
     * `lifecycle.shutdownDeadline` plus the 3 seconds it takes to flush logs.
     * @defaultValue 30 seconds
     */
    shutdownTimeout?: number;
    /**
     * Connects this machine to a bridge, which splits the shards over several machines. The bridge decides
     * which shards and clusters run here, so leave out the options for those.
     */
    bridge?: BridgeConnection;
}

const SET_BY_BRIDGE = ['totalShards', 'totalClusters', 'shardsPerClusters', 'shardList', 'clusterList'] as const;

export interface HybridClusterManager extends ClusterManager {
    /**
     * Restarts every cluster on the code that's on disk now, one at a time and without going offline. Each
     * replacement connects first, then takes over, and the old cluster finishes its work and stops.
     *
     * Rejects if a replacement can't start. Its old cluster keeps running, and so do the ones after it.
     */
    reload(options?: ReloadOptions): Promise<void>;
}

/**
 * Creates a manager that runs a built seedcord bot as clusters and stops them cleanly on SIGTERM and
 * SIGINT. Call `spawn()` on it to start them. The token defaults to `DISCORD_BOT_TOKEN`.
 * SIGUSR2 reloads the clusters, except on Windows, which doesn't have it.
 */
export function createClusterManager(file: string, options: CreateClusterManagerOptions = {}): HybridClusterManager {
    const { shutdownTimeout = 30_000, clusterOptions, bridge, ...rest } = options;
    const extra = bridge ? SET_BY_BRIDGE.filter((name) => rest[name] !== undefined) : [];
    if (extra.length > 0) throw new Error(`The bridge decides this, so remove it from the manager: ${extra.join(', ')}`);
    const manager = new ClusterManager(file, {
        ...rest,
        token: rest.token ?? process.env.DISCORD_BOT_TOKEN,
        mode: 'process',
        // Ctrl+C reaches the whole process group. A cluster that got it from the terminal and then again
        // from the manager would die at once, because seedcord only handles the first signal.
        clusterOptions: { detached: process.platform !== 'win32', ...clusterOptions } as ChildProcessOptions
    });

    const reloader = new Reloader(manager, shutdownTimeout);
    const reload = (reloadOptions?: ReloadOptions): Promise<void> => reloader.run(reloadOptions);

    let stopping = false;
    const stop = (exitCode: number): void => {
        if (stopping) return;
        stopping = true;
        manager.respawn = false;
        manager.queue.stop();
        reloader.stop();
        machine?.stop();
        const clusters = [...manager.clusters.values()].map(processOf).filter((child): child is ChildProcess => child !== null);
        void stopAll(new Set([...clusters, ...reloader.processes]), shutdownTimeout).then(async () => {
            await machine?.leave();
            process.exit(exitCode);
        });
    };
    // A service manager starts it again after exit code 1, and it can wait for other shards then.
    const machine = bridge ? new Machine(manager, bridge, () => stop(1)) : null;
    process.on('SIGTERM', () => stop(0));
    process.on('SIGINT', () => stop(0));
    if (process.platform !== 'win32')
        process.on('SIGUSR2', () => void reload().catch((error: unknown) => console.error('The reload stopped.', error)));
    return Object.assign(manager, { reload });
}
