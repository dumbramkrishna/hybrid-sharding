import { Plugin, ShutdownPhase } from '@seedcord/gateway';
import { ClusterClient } from 'discord-hybrid-sharding';

import { clusterInfo } from './clusterInfo';
import { connectEarly } from './earlyLogin';
import { EventGate } from './eventGate';
import { STANDBY_ENV, WATCH_ENV } from './messages';

import type { ClusterInfo } from './clusterInfo';
import type { ClusterMessage, ManagerMessage } from './messages';
import type { CoreBase } from '@seedcord/gateway';
import type { Awaitable, Serialized } from 'discord-hybrid-sharding';
import type { Client } from 'discord.js';

export interface HybridShardingOptions {
    /**
     * How long this cluster's shards may take to connect, in milliseconds.
     * @defaultValue 30 seconds, plus 7 seconds for each shard
     */
    loginTimeout?: number;
}

export interface BroadcastOptions<TContext> {
    /** A JSON value passed to the function as its second argument. */
    context?: TContext;
    /** How long to wait for every cluster, in milliseconds. */
    timeout?: number;
}

/** The signals that start seedcord's shutdown. */
const STOP_SIGNALS = ['SIGTERM', 'SIGINT'] as const;

/** Connects a seedcord gateway bot to the discord-hybrid-sharding manager that started it. */
export class HybridSharding extends Plugin {
    /** This process's cluster, or `null` when no cluster manager started it. */
    public readonly info: ClusterInfo | null = clusterInfo();

    #client: ClusterClient<Client> | null = null;
    #gate: EventGate | null = null;
    readonly #isReplacement = process.env[STANDBY_ENV] !== undefined;
    /** False while this process waits to replace a cluster, and once another one replaced it. */
    #active = !this.#isReplacement;
    readonly #go = Promise.withResolvers<{ handled: string[]; since: number } | null>();
    /** Aborts when this process has to stop before it finished starting. seedcord waits for that first. */
    readonly #stop = new AbortController();
    readonly #loginTimeout: number;

    public constructor(host: CoreBase, options: HybridShardingOptions = {}) {
        const loginTimeout = options.loginTimeout ?? 30_000 + 7_000 * (clusterInfo()?.shards.length ?? 0);
        super(host, {
            // init() connects the shards and reports its own timeout, so seedcord's has to come later.
            init: { timeout: Number.isFinite(loginTimeout) && loginTimeout > 0 ? loginTimeout + 5_000 : 5_000 },
            // A replacement waits here until the old cluster lets go.
            ready: { timeout: 30_000 },
            // Stop watching the manager before anything drains, so a late disconnect can't cut shutdown short.
            dispose: { phase: ShutdownPhase.Unbind }
        });
        if (!(Number.isFinite(loginTimeout) && loginTimeout > 0))
            this.rejectOptions('loginTimeout must be a positive number of milliseconds');
        this.#loginTimeout = loginTimeout;
    }

    /**
     * True on the cluster that has shard 0, and when the bot runs without clusters. During a reload it's
     * only true for the one of the two processes that handles events.
     */
    public get isPrimary(): boolean {
        return this.#active && (this.info?.shards.includes(0) ?? true);
    }

    /** The discord-hybrid-sharding client, or `null` when no cluster manager started this process. */
    public get client(): ClusterClient<Client> | null {
        return this.#client;
    }

    /**
     * Runs a function on every cluster and returns one result per cluster. Without clusters it runs once,
     * here. The function is sent as source text, so it can't use imports or variables from outside itself.
     */
    public async broadcastEval<TResult, TContext = undefined>(
        fn: (client: Client, context: Serialized<TContext>) => Awaitable<TResult>,
        options: BroadcastOptions<TContext> = {}
    ): Promise<Serialized<TResult>[]> {
        if (this.#client) return await this.#client.broadcastEval<TResult, TContext>(fn, options);
        if (this.info) throw new Error('broadcastEval was called before the HybridSharding plugin started.');

        const result = await fn(this.core.bot.client, throughJson(options.context) as Serialized<TContext>);
        return [throughJson(result) as Serialized<TResult>];
    }

    public override async init(): Promise<void> {
        if (!this.info) {
            this.logger.debug('No cluster manager started this process, so it runs without clusters.');
            return;
        }
        this.#assertShardOptions(this.info);

        const { client, botToken } = this.core.bot;
        this.#gate = new EventGate(client);
        if (process.env[WATCH_ENV] !== undefined) this.#gate.watch();
        for (const signal of STOP_SIGNALS) process.on(signal, this.#stopStarting);
        process.on('message', this.#onMessage);
        process.once('disconnect', this.#onManagerGone);
        if (!process.connected) this.#onManagerGone();

        const { id, count, shards } = this.info;
        this.logger.info(`Connecting cluster ${id + 1} of ${count} with shards ${shards.join(', ')}`);
        this.#client = new ClusterClient<Client>(client);
        try {
            await connectEarly(client, this.#gate, botToken, {
                timeout: this.#loginTimeout,
                standby: this.#isReplacement,
                stop: this.#stop.signal
            });
        } catch (error) {
            this.#ignoreSignals();
            this.#ignoreManager();
            throw error;
        }
    }

    public override async ready(): Promise<void> {
        if (this.#gate && this.#isReplacement) {
            tell({ hybridSharding: 'standby' });
            const go = await this.#go.promise;
            // Stopping, so the events it kept stay with the old cluster.
            if (!go) return;
            this.#active = true;
            this.#gate.take(go.handled, go.since);
        }
        this.#ignoreSignals();
        this.#client?.triggerReady();
    }

    public override async dispose(): Promise<void> {
        this.#ignoreSignals();
        this.#ignoreManager();
    }

    readonly #stopStarting = (): void => {
        // seedcord lets a second signal stop the process at once, and a listener left here would prevent that.
        this.#ignoreSignals();
        this.#stop.abort(new Error('This cluster was told to stop while it was starting.'));
        this.#go.resolve(null);
    };

    #ignoreSignals(): void {
        for (const signal of STOP_SIGNALS) process.off(signal, this.#stopStarting);
    }

    #ignoreManager(): void {
        process.off('message', this.#onMessage);
        process.off('disconnect', this.#onManagerGone);
    }

    // discord-hybrid-sharding sends its own messages over the same channel.
    readonly #onMessage = (message: Partial<ManagerMessage> | null): void => {
        switch (message?.hybridSharding) {
            case 'watch':
                this.#gate?.watch();
                break;
            case 'unwatch':
                this.#active = true;
                this.#gate?.resume();
                break;
            case 'release':
                this.#active = false;
                tell({ hybridSharding: 'released', handled: this.#gate?.release() ?? [] });
                break;
            case 'go':
                this.#go.resolve({ handled: message.handled ?? [], since: message.since ?? 0 });
        }
    };

    // Without this, a crashed manager leaves its clusters connected next to the ones that replace them.
    readonly #onManagerGone = (): void => {
        this.logger.error('The cluster manager is gone, so this cluster is shutting down.');
        this.#stopStarting();
        // seedcord's own SIGTERM listener runs the coordinated shutdown.
        if (!process.emit('SIGTERM', 'SIGTERM')) process.exit(1);
    };

    // Every cluster would otherwise connect every shard and answer each interaction again.
    #assertShardOptions({ shards, totalShards }: ClusterInfo): void {
        const { clientOptions } = this.core.config.bot;
        const configured = Array.isArray(clientOptions.shards) ? clientOptions.shards : [];
        const matches = configured.length === shards.length && shards.every((shard) => configured.includes(shard));
        if (!matches || clientOptions.shardCount !== totalShards)
            throw new Error("clientOptions doesn't hold this cluster's shards. Add ...shardOptions() to it.");
    }
}

function tell(message: ClusterMessage): void {
    process.send?.(message);
}

// What a value looks like after it has crossed to another cluster and back.
function throughJson(value: unknown): unknown {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value) ?? 'null');
}
