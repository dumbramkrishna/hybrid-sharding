import { ClusterManager } from 'discord-hybrid-sharding';

import { processOf, Reloader, stopAll } from './reload';

import type { ReloadOptions } from './reload';
import type { ChildProcessOptions, ClusterManagerOptions } from 'discord-hybrid-sharding';
import type { ChildProcess } from 'node:child_process';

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
}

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
    const { shutdownTimeout = 30_000, clusterOptions, ...rest } = options;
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
    const stop = (): void => {
        if (stopping) return;
        stopping = true;
        manager.respawn = false;
        manager.queue.stop();
        reloader.stop();
        const clusters = [...manager.clusters.values()].map(processOf).filter((child): child is ChildProcess => child !== null);
        void stopAll(new Set([...clusters, ...reloader.processes]), shutdownTimeout).then(() => process.exit(0));
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    if (process.platform !== 'win32')
        process.on('SIGUSR2', () => void reload().catch((error: unknown) => console.error('The reload stopped.', error)));
    return Object.assign(manager, { reload });
}
