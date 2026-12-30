import { ClusterManager } from 'discord-hybrid-sharding';

import type { ChildProcessOptions, ClusterManagerOptions } from 'discord-hybrid-sharding';
import type { ChildProcess } from 'node:child_process';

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

/**
 * Creates a manager that runs a built seedcord bot as clusters and stops them cleanly on SIGTERM and
 * SIGINT. Call `spawn()` on it to start them. The token defaults to `DISCORD_BOT_TOKEN`.
 */
export function createClusterManager(file: string, options: CreateClusterManagerOptions = {}): ClusterManager {
    const { shutdownTimeout = 30_000, clusterOptions, ...rest } = options;
    const manager = new ClusterManager(file, {
        ...rest,
        token: rest.token ?? process.env.DISCORD_BOT_TOKEN,
        mode: 'process',
        // Ctrl+C reaches the whole process group. A cluster that got it from the terminal and then again
        // from the manager would die at once, because seedcord only handles the first signal.
        clusterOptions: { detached: process.platform !== 'win32', ...clusterOptions } as ChildProcessOptions
    });

    let stopping = false;
    const stop = (): void => {
        if (stopping) return;
        stopping = true;
        void stopClusters(manager, shutdownTimeout).then(() => process.exit(0));
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    return manager;
}

async function stopClusters(manager: ClusterManager, timeout: number): Promise<void> {
    manager.respawn = false;
    manager.queue.stop();

    const running = [...manager.clusters.values()]
        .map((cluster) => cluster.thread?.process as ChildProcess | null | undefined)
        .filter((child): child is ChildProcess => !!child && child.exitCode === null && child.signalCode === null);

    const exits = running.map((child) => new Promise<void>((resolve) => child.once('exit', () => resolve())));
    for (const child of running) child.kill('SIGTERM');
    const timer = setTimeout(() => {
        for (const child of running) child.kill('SIGKILL');
    }, timeout);
    await Promise.all(exits);
    clearTimeout(timer);
}
