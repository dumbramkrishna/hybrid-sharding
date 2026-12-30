import { Plugin, ShutdownPhase } from '@seedcord/gateway';
import { ClusterClient } from 'discord-hybrid-sharding';

import { clusterInfo } from './clusterInfo';
import { connectEarly } from './earlyLogin';

import type { ClusterInfo } from './clusterInfo';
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

/** Connects a seedcord gateway bot to the discord-hybrid-sharding manager that started it. */
export class HybridSharding extends Plugin {
    /** This process's cluster, or `null` when no cluster manager started it. */
    public readonly info: ClusterInfo | null = clusterInfo();

    #client: ClusterClient<Client> | null = null;
    readonly #loginTimeout: number;

    public constructor(host: CoreBase, options: HybridShardingOptions = {}) {
        const loginTimeout = options.loginTimeout ?? 30_000 + 7_000 * (clusterInfo()?.shards.length ?? 0);
        super(host, {
            // init() connects the shards and reports its own timeout, so seedcord's has to come later.
            init: { timeout: Number.isFinite(loginTimeout) && loginTimeout > 0 ? loginTimeout + 5_000 : 5_000 },
            // Stop watching the manager before anything drains, so a late disconnect can't cut shutdown short.
            dispose: { phase: ShutdownPhase.Unbind }
        });
        if (!(Number.isFinite(loginTimeout) && loginTimeout > 0))
            this.rejectOptions('loginTimeout must be a positive number of milliseconds');
        this.#loginTimeout = loginTimeout;
    }

    /** True on the cluster that has shard 0, and when the bot runs without clusters. */
    public get isPrimary(): boolean {
        return this.info?.shards.includes(0) ?? true;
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

        process.once('disconnect', this.#onManagerGone);
        if (!process.connected) this.#onManagerGone();

        const { id, count, shards } = this.info;
        this.logger.info(`Connecting cluster ${id + 1} of ${count} with shards ${shards.join(', ')}`);
        const { client, botToken } = this.core.bot;
        this.#client = new ClusterClient<Client>(client);
        try {
            await connectEarly(client, botToken, this.#loginTimeout);
        } catch (error) {
            process.off('disconnect', this.#onManagerGone);
            throw error;
        }
    }

    public override async ready(): Promise<void> {
        this.#client?.triggerReady();
    }

    public override async dispose(): Promise<void> {
        process.off('disconnect', this.#onManagerGone);
    }

    // Without this, a crashed manager leaves its clusters connected next to the ones that replace them.
    readonly #onManagerGone = (): void => {
        this.logger.error('The cluster manager is gone, so this cluster is shutting down.');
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

// What a value looks like after it has crossed to another cluster and back.
function throughJson(value: unknown): unknown {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value) ?? 'null');
}
