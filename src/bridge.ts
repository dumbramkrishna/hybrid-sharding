import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:tls';
import { setTimeout as sleep } from 'node:timers/promises';

import { fetchRecommendedShards } from 'discord-hybrid-sharding';

import { keyFrom, Link, TLS } from './link';
import { makePlan } from './plan';

import type { Assignment, EvalRequest, EvalResult, Hello, Plan } from './plan';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';

export interface BridgeOptions {
    port: number;
    /**
     * The address to listen on.
     * @defaultValue every address of this machine
     */
    host?: string;
    /** At least 16 characters, and the same on every machine. Who has it can run code in your bot. */
    secret: string;
    /** How many machines share the shards. Any more that connect wait until one of them leaves. */
    machines: number;
    shardsPerClusters: number;
    /**
     * How many shards the whole bot has. `'auto'` asks Discord, which needs the token.
     * @defaultValue 'auto'
     */
    totalShards?: number | 'auto';
    /** @defaultValue `DISCORD_BOT_TOKEN` */
    token?: string;
}

export interface Bridge {
    port: number;
    /** Stops the bridge. The machines keep running and connect again once there's a new one. */
    close(): Promise<void>;
}

/** How long a new bridge waits for machines that already run shards before it gives any out. */
const SETTLE_FOR = 10_000;
/** How long a machine that vanished keeps its place. Its clusters may still be running, or shutting down. */
const KEEP_PLACE_FOR = 60_000;
/** Discord normally lets one shard log in every 5 seconds. */
const LOGIN_GAP = 5_000;

interface Place {
    /** Null while nobody has had it since the bridge started or the last machine left. */
    key: string | null;
    name: string;
    link: Link | null;
    lost?: NodeJS.Timeout;
}

/** Starts the program that splits a bot's shards over several machines and connects them. */
export async function createBridge(options: BridgeOptions): Promise<Bridge> {
    const { port, host, machines, shardsPerClusters, totalShards = 'auto' } = options;
    for (const [name, value] of Object.entries({ machines, shardsPerClusters, ...(totalShards === 'auto' ? {} : { totalShards }) }))
        if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive whole number.`);
    const token = options.token ?? process.env.DISCORD_BOT_TOKEN;
    if (totalShards === 'auto' && !token) throw new Error("totalShards: 'auto' needs the bot's token. Set DISCORD_BOT_TOKEN.");

    const key = keyFrom(options.secret);
    const shardCount = async (): Promise<number> => (totalShards === 'auto' ? await fetchRecommendedShards(token!, 1000) : totalShards);
    const places = new Places(async () => makePlan(await shardCount(), shardsPerClusters, machines));
    // Fails now and not once the machines connect, if the numbers don't fit.
    if (totalShards !== 'auto') makePlan(totalShards, shardsPerClusters, machines);

    const sockets = new Set<TLSSocket>();
    const server = createServer({ ...TLS, pskCallback: () => key }, (socket) => {
        sockets.add(socket);
        socket.once('close', () => sockets.delete(socket));
        places.connect(socket);
    });
    server.listen(port, host);
    await once(server, 'listening');
    const settled = setTimeout(() => places.open(), SETTLE_FOR);

    return {
        port: (server.address() as AddressInfo).port,
        async close() {
            clearTimeout(settled);
            places.close();
            const closed = once(server, 'close');
            server.close();
            for (const socket of sockets) socket.destroy();
            await closed;
        }
    };
}

/** Knows which machine has which part of the plan. Its timers don't keep the process running, the server does. */
class Places {
    readonly #makePlan: () => Promise<Plan>;
    readonly #logins = new Logins();
    #plan: Plan | null = null;
    #places: Place[] = [];
    #waiting: { link: Link; name: string; resolve: (assignment: Assignment) => void }[] = [];
    #isOpen = false;
    #isAssigning = false;

    public constructor(plan: () => Promise<Plan>) {
        this.#makePlan = plan;
    }

    public connect(socket: TLSSocket): void {
        const link: Link = new Link(socket, (name, body) => {
            if (name === 'hello') return this.#hello(link, body);
            if (name === 'login') return this.#logins.wait(link, body);
            if (name === 'loggedIn') return this.#logins.done(link);
            if (name === 'eval') return this.#eval(link, body);
            if (name === 'bye') this.#leave(link);
            return null;
        });
        void link.closed.then(() => this.#lose(link));
    }

    /** Starts giving out places. */
    public open(): void {
        this.#isOpen = true;
        void this.#assign();
    }

    public close(): void {
        this.#isOpen = false;
        for (const { lost } of this.#places) clearTimeout(lost);
    }

    #hello(link: Link, { name, held }: Hello): Promise<Assignment> | Assignment {
        if (!held) {
            const { promise, resolve } = Promise.withResolvers<Assignment>();
            this.#waiting.push({ link, name, resolve });
            void this.#assign();
            return promise;
        }

        // This bridge is newer than what the machines run, so it goes on with their plan.
        if (!this.#plan) this.#use(held.plan);
        const place = this.#places[held.place];
        const isSamePlan = JSON.stringify(this.#plan) === JSON.stringify(held.plan);
        if (!isSamePlan || !place || (place.key !== null && place.key !== held.key)) throw new Error('Another machine runs its shards now.');
        this.#fill(place, link, name, held.key);
        return held;
    }

    async #assign(): Promise<void> {
        if (!this.#isOpen || this.#isAssigning || this.#waiting.length === 0) return;
        this.#isAssigning = true;
        try {
            if (!this.#plan) {
                const plan = await this.#makePlan();
                // A machine that runs shards can have connected in the meantime.
                if (!this.#plan) this.#use(plan);
            }
        } catch (error) {
            console.error("The bridge couldn't split the shards and tries again in 10 seconds.", error);
            setTimeout(() => void this.#assign(), 10_000).unref();
            return;
        } finally {
            this.#isAssigning = false;
        }

        const plan = this.#plan!;
        // A machine that restarted gets its own place back before anyone else can take it.
        for (const isOwn of [true, false]) {
            for (const machine of [...this.#waiting]) {
                const place = this.#places.findIndex(({ key, link, name }) => (isOwn ? key !== null && !link && name === machine.name : key === null));
                if (place === -1) continue;
                this.#waiting.splice(this.#waiting.indexOf(machine), 1);
                const key = randomUUID();
                this.#fill(this.#places[place]!, machine.link, machine.name, key);
                machine.resolve({ key, place, plan });
            }
        }
    }

    #use(plan: Plan): void {
        this.#plan = plan;
        this.#places = plan.machines.map(() => ({ key: null, name: '', link: null }));
    }

    #fill(place: Place, link: Link, name: string, key: string): void {
        clearTimeout(place.lost);
        Object.assign(place, { link, name, key });
        const shards = this.#plan!.machines[this.#places.indexOf(place)]!.flatMap((cluster) => cluster.shards);
        console.log(`${name} runs shards ${shards[0]} to ${shards.at(-1)}`);
    }

    #lose(link: Link): void {
        this.#logins.drop(link);
        this.#waiting = this.#waiting.filter((machine) => machine.link !== link);
        const place = this.#places.find((entry) => entry.link === link);
        if (!place) return;
        console.log(`${place.name} lost its connection. Its shards stay reserved for a minute.`);
        place.link = null;
        place.lost = setTimeout(() => this.#free(place), KEEP_PLACE_FOR).unref();
        void this.#assign();
    }

    #leave(link: Link): void {
        const place = this.#places.find((entry) => entry.link === link);
        if (!place) return;
        console.log(`${place.name} left`);
        this.#free(place);
    }

    #free(place: Place): void {
        Object.assign(place, { link: null, key: null, name: '' });
        // Nothing runs anymore, so the next machines can start with new numbers.
        if (this.#places.every(({ key }) => key === null)) this.#plan = null;
        void this.#assign();
    }

    async #eval(from: Link, request: EvalRequest): Promise<EvalResult[]> {
        const others = this.#places.flatMap(({ link }) => (link && link !== from ? [link] : []));
        const results = await Promise.all(
            others.map((link) =>
                link.request<EvalResult[]>('eval', request).catch((error: unknown) => {
                    if (!link.isOpen) return [];
                    throw error;
                })
            )
        );
        return results.flat();
    }
}

/** Lets one cluster log in at a time, over all machines. */
class Logins {
    #queue: { link: Link; shards: number; resolve: () => void }[] = [];
    #current: { link: Link; done: () => void } | null = null;
    #isRunning = false;

    public wait(link: Link, { shards }: { shards: number }): Promise<void> {
        const { promise, resolve } = Promise.withResolvers<void>();
        this.#queue.push({ link, shards, resolve });
        void this.#run();
        return promise;
    }

    public done(link: Link): void {
        if (this.#current?.link === link) this.#current.done();
    }

    public drop(link: Link): void {
        this.#queue = this.#queue.filter((entry) => entry.link !== link);
        this.done(link);
    }

    async #run(): Promise<void> {
        if (this.#isRunning) return;
        this.#isRunning = true;
        for (let next; (next = this.#queue.shift()); ) {
            const { promise, resolve } = Promise.withResolvers<void>();
            this.#current = { link: next.link, done: resolve };
            // One that hangs mustn't hold up the others forever.
            const timer = setTimeout(resolve, 60_000 + 7_000 * next.shards).unref();
            next.resolve();
            await promise;
            clearTimeout(timer);
            this.#current = null;
            await sleep(LOGIN_GAP, undefined, { ref: false });
        }
        this.#isRunning = false;
    }
}
