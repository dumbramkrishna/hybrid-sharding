import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

import { GENERATION_ENV, STANDBY_ENV, WATCH_ENV } from './messages';

import type { ClusterMessage, ManagerMessage } from './messages';
import type { Cluster, ClusterManager } from 'discord-hybrid-sharding';
import type { ChildProcess } from 'node:child_process';

export interface ReloadOptions {
    /**
     * How long a replacement may take to connect and start, in milliseconds.
     * @defaultValue 60 seconds, plus 7 seconds for each of its shards
     */
    timeout?: number;
    /**
     * How long to wait between the logins of two replacements, in milliseconds.
     * @defaultValue 7 seconds
     */
    delay?: number;
}

/** How long a cluster gets to answer `release`. One that takes longer is frozen. */
const RELEASE_TIMEOUT = 5_000;
/**
 * How long both clusters stay connected before the handover. An event from just before the replacement
 * connected only reaches the old cluster, and that can take a moment.
 */
const OVERLAP = 2_000;

/** Replaces a manager's clusters one at a time, while the others and the one being replaced keep working. */
export class Reloader {
    readonly #manager: ClusterManager;
    readonly #shutdownTimeout: number;
    readonly #generations = new Map<number, number>();
    #running = false;
    #stopped = false;

    /** Processes that the manager's own list doesn't have: a replacement that starts, or a cluster that stops. */
    public readonly processes = new Set<ChildProcess>();

    public constructor(manager: ClusterManager, shutdownTimeout: number) {
        this.#manager = manager;
        this.#shutdownTimeout = shutdownTimeout;
    }

    /** Starts no more replacements. */
    public stop(): void {
        this.#stopped = true;
    }

    public async run({ timeout, delay = 7_000 }: ReloadOptions = {}): Promise<void> {
        if (this.#stopped) throw new Error("The manager is stopping, so it can't reload.");
        if (this.#running) throw new Error('A reload is already running.');
        const clusters = [...this.#manager.clusters.values()];
        if (clusters.length === 0 || clusters.length < this.#manager.totalClusters || clusters.some(({ ready }) => !ready))
            throw new Error('Some clusters are still starting. Reload once every cluster is ready.');

        this.#running = true;
        try {
            await this.#assertEnoughLogins(clusters);
            let connectedAt = 0;
            for (const { id } of clusters) {
                await sleep(Math.max(0, connectedAt + delay - Date.now()));
                if (this.#stopped) throw new Error('The manager is stopping.');
                connectedAt = await this.#replace(id, timeout);
            }
        } finally {
            this.#running = false;
        }
    }

    // Discord resets the token of a bot that runs out.
    async #assertEnoughLogins(clusters: Cluster[]): Promise<void> {
        const shards = clusters.reduce((sum, { shardList }) => sum + shardList.length, 0);
        // A cluster asks, because its client is set up to reach Discord.
        const script = "this.rest.get('/gateway/bot').then((info) => info.session_start_limit.remaining)";
        const remaining = (await clusters[0]!.eval(script, undefined, 15_000)) as number;
        if (remaining < shards)
            throw new Error(`A reload needs ${shards} logins, and Discord allows ${remaining} more today.`);
    }

    /** Returns when the replacement had connected. */
    async #replace(id: number, timeout?: number): Promise<number> {
        const old = this.#manager.clusters.get(id)!;
        const generation = (this.#generations.get(id) ?? 0) + 1;
        const next = this.#manager.createCluster(id, old.shardList, this.#manager.totalShards, true);
        const env = next.env as unknown as NodeJS.ProcessEnv;
        env[GENERATION_ENV] = String(generation);
        env[STANDBY_ENV] = '1';
        // One that can't start must not be started again. The old cluster is still there.
        const { max } = next.restarts;
        next.restarts.max = 0;

        // The old cluster can crash and come back in the meantime.
        const oldEnv = old.env as unknown as NodeJS.ProcessEnv;
        oldEnv[WATCH_ENV] = '1';
        let crashedAt = 0;
        const onCrash = (): void => void (crashedAt = Date.now());
        old.on('death', onCrash);
        tell(processOf(old), { hybridSharding: 'watch' });
        await next.spawn();
        // If it crashes later on, it starts as a normal cluster.
        delete env[STANDBY_ENV];
        const replacement = processOf(next)!;
        this.processes.add(replacement);
        let connectedAt: number;
        let handled: string[];
        try {
            await answer(replacement, 'standby', timeout ?? 60_000 + 7_000 * next.shardList.length);
            connectedAt = Date.now();
            await sleep(OVERLAP);
            if (this.#stopped) throw new Error('the manager is stopping');
            if (!isRunning(replacement)) throw new Error('it stopped before it took over');
            handled = await this.#release(processOf(old));
            if (this.#stopped) throw new Error('the manager is stopping');
            // The old cluster takes events again after `unwatch`. If it was frozen, the manager restarts it.
            if (!isRunning(replacement)) throw new Error('it stopped before it took over');
        } catch (error) {
            tell(processOf(old), { hybridSharding: 'unwatch' });
            await this.#stopProcess(replacement);
            throw new Error(`Cluster ${id} wasn't replaced, and the old one keeps running: ${(error as Error).message}`, { cause: error });
        } finally {
            delete oldEnv[WATCH_ENV];
            old.off('death', onCrash);
        }

        // Nothing below waits until the swap is done, so a replacement that dies now is restarted.
        const leaving = processOf(old);
        next.restarts.max = max;
        this.#generations.set(id, generation);
        this.#manager.clusters.set(id, next);
        this.processes.delete(replacement);
        tell(replacement, { hybridSharding: 'go', handled, since: crashedAt });

        if (leaving) this.processes.add(leaving);
        // Sends SIGTERM, which starts seedcord's shutdown, and forgets the process so that it isn't restarted.
        old.kill({ force: true });
        if (leaving) await this.#stopProcess(leaving);
        return connectedAt;
    }

    async #release(cluster: ChildProcess | null): Promise<string[]> {
        if (!cluster) return [];
        try {
            const released = answer(cluster, 'released', RELEASE_TIMEOUT);
            tell(cluster, { hybridSharding: 'release' });
            return (await released).handled;
        } catch {
            // It could wake up and answer commands next to its replacement.
            cluster.kill('SIGKILL');
            return [];
        }
    }

    async #stopProcess(child: ChildProcess): Promise<void> {
        await stopAll([child], this.#shutdownTimeout);
        this.processes.delete(child);
    }
}

/** Sends SIGTERM to processes, SIGKILL to those that take too long, and waits until all are gone. */
export async function stopAll(children: Iterable<ChildProcess>, timeout: number): Promise<void> {
    const running = [...children].filter(isRunning);
    const exits = running.map((child) => once(child, 'exit'));
    // seedcord stops at once on a second signal. `killed` only says that one was sent.
    for (const child of running) if (!child.killed) child.kill('SIGTERM');
    const timer = setTimeout(() => {
        for (const child of running) child.kill('SIGKILL');
    }, timeout);
    await Promise.all(exits);
    clearTimeout(timer);
}

export function processOf(cluster: Cluster): ChildProcess | null {
    return (cluster.thread?.process as ChildProcess | null | undefined) ?? null;
}

function isRunning(child: ChildProcess): boolean {
    return child.exitCode === null && child.signalCode === null;
}

function tell(child: ChildProcess | null, message: ManagerMessage): void {
    // The callback keeps an error about a process that just died from being thrown.
    if (child?.connected) child.send(message, () => {});
}

type Answer<Type> = Extract<ClusterMessage, { hybridSharding: Type }>;

async function answer<Type extends ClusterMessage['hybridSharding']>(child: ChildProcess, type: Type, timeout: number): Promise<Answer<Type>> {
    const { promise, resolve, reject } = Promise.withResolvers<Answer<Type>>();
    const onMessage = (message: unknown): void => {
        if ((message as Partial<ClusterMessage> | null)?.hybridSharding === type) resolve(message as Answer<Type>);
    };
    const onExit = (): void => reject(new Error('it stopped before it was ready'));
    const timer = setTimeout(() => reject(new Error(`it didn't answer within ${timeout}ms`)), timeout);
    child.on('message', onMessage);
    child.once('exit', onExit);
    if (!isRunning(child)) onExit();
    try {
        return await promise;
    } finally {
        clearTimeout(timer);
        child.off('message', onMessage);
        child.off('exit', onExit);
    }
}
