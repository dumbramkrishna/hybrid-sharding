import { once } from 'node:events';
import { hostname } from 'node:os';
import { connect } from 'node:tls';
import { setTimeout as sleep } from 'node:timers/promises';

import { keyFrom, Link, TLS } from './link';

import type { Assignment, EvalRequest, EvalResult, Hello, PlannedCluster } from './plan';
import type { Cluster, ClusterManager } from 'discord-hybrid-sharding';

export interface BridgeConnection {
    /** The bridge's address. Use one on a private network. */
    host: string;
    port: number;
    /** The same secret the bridge has. */
    secret: string;
    /**
     * Tells this machine from the others. One that restarts under the same name gets its shards back at once.
     * @defaultValue the machine's hostname
     */
    name?: string;
}

const RETRY_AFTER = 1_000;

type Eval = ClusterManager['broadcastEval'];

/** Connects a manager to the bridge, which decides what it runs. */
export class Machine {
    readonly #manager: ClusterManager;
    readonly #connection: BridgeConnection;
    readonly #key: Buffer;
    readonly #onReplaced: () => void;
    readonly #localEval: Eval;
    readonly #assigned = Promise.withResolvers<Assignment>();
    #assignment: Assignment | null = null;
    #link: Link | null = null;
    #isStopped = false;
    #isConnecting = false;

    /** Calls `onReplaced` if another machine took over while this one was cut off. */
    public constructor(manager: ClusterManager, connection: BridgeConnection, onReplaced: () => void) {
        this.#manager = manager;
        this.#connection = connection;
        this.#key = keyFrom(connection.secret);
        this.#onReplaced = onReplaced;

        // Clusters reach this one too, when they call their own broadcastEval().
        this.#localEval = manager.broadcastEval.bind(manager) as Eval;
        manager.broadcastEval = this.#evalEverywhere.bind(this) as Eval;
        manager.on('clusterCreate', (cluster) => this.#takeTurns(cluster));

        const spawn = manager.spawn.bind(manager);
        manager.spawn = async (options) => {
            const { totalShards } = (await this.#join()).plan;
            const clusters = this.#clusters;
            manager.totalShards = totalShards;
            manager.shardList = clusters.flatMap(({ shards }) => shards);
            manager.clusterList = clusters.map(({ id }) => id);
            manager.shardsPerClusters = clusters[0]!.shards.length;
            return spawn({ ...options, amount: totalShards });
        };
    }

    /** Starts no more clusters. */
    public stop(): void {
        this.#isStopped = true;
    }

    /** Gives the shards back. Call it once the clusters are gone. */
    public async leave(): Promise<void> {
        const link = this.#link;
        if (!link) return;
        link.send('bye');
        link.end();
        await Promise.race([link.closed, sleep(1_000)]);
    }

    get #clusters(): PlannedCluster[] {
        return this.#assignment ? this.#assignment.plan.machines[this.#assignment.place]! : [];
    }

    #join(): Promise<Assignment> {
        if (!this.#isConnecting) {
            this.#isConnecting = true;
            void this.#stayConnected();
        }
        return this.#assigned.promise;
    }

    async #stayConnected(): Promise<void> {
        const { host, port, name = hostname() } = this.#connection;
        let isReported = false;
        while (!this.#isStopped) {
            try {
                const link = await this.#connect();
                isReported = false;
                const waiting = setTimeout(() => {
                    console.log('The bridge has no shards for this machine yet, so it waits until another one leaves.');
                }, 15_000);
                this.#link = link;
                const hello: Hello = { name, held: this.#assignment };
                try {
                    this.#assignment = await link.request<Assignment>('hello', hello);
                } catch (error) {
                    if (!link.isOpen) throw error;
                    console.error(`This machine stops, because the bridge doesn't want it back: ${(error as Error).message}`);
                    this.#onReplaced();
                    return;
                } finally {
                    clearTimeout(waiting);
                }
                this.#assigned.resolve(this.#assignment);
                await link.closed;
                if (!this.#isStopped) console.error('Lost the connection to the bridge. The clusters keep running.');
            } catch (error) {
                if (!isReported) console.error(`Can't reach the bridge at ${host}:${port}, so this keeps trying. ${(error as Error).message}`);
                isReported = true;
            }
            this.#link = null;
            await sleep(RETRY_AFTER);
        }
    }

    async #connect(): Promise<Link> {
        const { host, port } = this.#connection;
        const socket = connect({
            ...TLS,
            host,
            port,
            timeout: 10_000,
            pskCallback: () => ({ psk: this.#key, identity: 'machine' }),
            // There's no certificate to check. Only a bridge with the secret gets this far.
            checkServerIdentity: () => undefined
        });
        socket.once('timeout', () => socket.destroy(new Error('It took too long.')));
        await once(socket, 'secureConnect');
        socket.setTimeout(0);
        return new Link(socket, (name, body) => (name === 'eval' ? this.#evalHere(body) : null));
    }

    /** Makes each start of a cluster wait until no other one is logging in, on any machine. */
    #takeTurns(cluster: Cluster): void {
        const spawn = cluster.spawn.bind(cluster);
        const kill = cluster.kill.bind(cluster);
        let attempt = 0;
        cluster.kill = (options) => {
            attempt++;
            kill(options);
        };
        cluster.spawn = async (timeout) => {
            const own = ++attempt;
            const link = this.#link;
            // Without a bridge there's nobody to wait for, and a crashed cluster has to come back.
            const hasTurn = (await link?.request('login', { shards: cluster.shardList.length }).then(() => true, () => false)) ?? false;
            const done = (): void => {
                cluster.off('ready', done);
                cluster.off('death', done);
                if (hasTurn) link!.send('loggedIn');
            };
            if (own !== attempt || this.#isStopped) {
                done();
                // It was killed while it waited, so this start never happens.
                return new Promise(() => {});
            }
            cluster.on('ready', done);
            cluster.on('death', done);
            return spawn(timeout);
        };
    }

    async #evalHere({ script, clusters, timeout }: EvalRequest): Promise<EvalResult[]> {
        const ids = [...this.#manager.clusters.keys()].filter((id) => !clusters || clusters.includes(id));
        if (ids.length === 0) return [];
        const values = await this.#localEval(script, { cluster: ids, timeout });
        return ids.map((cluster, index) => ({ cluster, value: values[index] ?? null }));
    }

    async #evalEverywhere(script: unknown, options: Parameters<Eval>[1] & { context?: unknown } = {}): Promise<unknown[]> {
        if (typeof script !== 'string' && typeof script !== 'function') throw new TypeError('broadcastEval needs a function.');
        const request: EvalRequest = {
            script: typeof script === 'function' ? `(${script.toString()})(this, ${JSON.stringify(options.context)})` : script,
            clusters: this.#targets(options),
            timeout: options.timeout
        };
        const isLocal = request.clusters?.every((id) => this.#clusters.some((cluster) => cluster.id === id)) ?? false;
        if (!isLocal && !this.#link) throw new Error("The bridge is offline, so the other machines can't answer.");
        const results = await Promise.all([this.#evalHere(request), isLocal ? [] : this.#link!.request<EvalResult[]>('eval', request)]);
        const values = results.flat().sort((a, b) => a.cluster - b.cluster).map(({ value }) => value);
        if (values.length === 0) throw new Error('No cluster is running that could answer.');
        return values;
    }

    /** The ids of the clusters that the options choose, or null for all of them. */
    #targets({ cluster, shard, guildId }: NonNullable<Parameters<Eval>[1]>): number[] | null {
        const { machines, totalShards } = this.#assignment?.plan ?? { machines: [], totalShards: 1 };
        const wanted = guildId ? Number((BigInt(guildId) >> 22n) % BigInt(totalShards)) : shard;
        if (wanted !== undefined && wanted !== null)
            return machines.flat().filter(({ shards }) => shards.includes(wanted)).map(({ id }) => id);
        if (cluster === undefined || cluster === null) return null;
        return Array.isArray(cluster) ? cluster : [cluster];
    }
}
