import { hash } from 'node:crypto';

import { Events } from 'discord.js';

import type { Client } from 'discord.js';

type Emission = unknown[];

interface Dispatch {
    key: string;
    at: number;
    emissions: Emission[];
}

/** How long a replacement keeps events. Longer than a handover takes. */
const HELD_FOR = 10_000;
/** How long a cluster remembers what it handled. Longer, so that it lists everything a replacement still has. */
const HANDLED_FOR = 20_000;
/** How long after the handover a replacement expects events that the old cluster already handled. */
const LATE_FOR = 5_000;

// These describe the process's own connection. Both clusters of a reload need theirs.
const OWN_EVENTS = new Set<unknown>([
    'ready',
    Events.CacheSweep,
    Events.ClientReady,
    Events.Debug,
    Events.Error,
    Events.Invalidated,
    Events.ShardDisconnect,
    Events.ShardError,
    Events.ShardReady,
    Events.ShardReconnecting,
    Events.ShardResume,
    Events.Warn
]);

/**
 * Decides which discord.js events reach the bot.
 *
 * During a reload the old cluster and its replacement are connected to the same shards, so Discord sends
 * both of them every event. discord.js emits `raw` for each one and then the events it turns it into, which
 * is how the gate tells that two clusters got the same one.
 */
export class EventGate {
    readonly #client: Client;
    #filter: ((emission: Emission) => boolean) | null = null;
    #handled: { key: string; at: number }[] = [];
    #held: Dispatch[] = [];

    public constructor(client: Client) {
        this.#client = client;
    }

    /**
     * Hands every event to `keep` in place of the bot, until the gate opens or changes. With `standby`,
     * only those about this process's connection, and the gate keeps the others for `take()`.
     */
    public hold(keep: (emission: Emission) => void, standby: boolean): void {
        this.#use((emission) => {
            if (standby && !OWN_EVENTS.has(emission[0])) return this.#holdBack(emission);
            keep(emission);
            return false;
        });
    }

    /** Lets every event through. */
    public open(): void {
        this.#use(null);
        this.#handled = [];
        this.#held = [];
    }

    /** Passes on events about this process's connection and keeps the latest of the others for `take()`. */
    public standBy(): void {
        this.#use((emission) => OWN_EVENTS.has(emission[0]) || this.#holdBack(emission));
    }

    /** Keeps an event for `take()`. Returns false, as a filter that stops it does. */
    #holdBack(emission: Emission): false {
        if (emission[0] === Events.Raw) {
            const now = Date.now();
            this.#held.push({ key: keyOf(emission[1]), at: now, emissions: [emission] });
            dropOlder(this.#held, now - HELD_FOR);
            return false;
        }
        // discord.js emits what it received before it was ready later on, after the `raw` of other events.
        const key = keyOfEmission(emission);
        const dispatch = key ? this.#held.find((entry) => entry.key === key) : this.#held.at(-1);
        dispatch?.emissions.push(emission);
        return false;
    }

    /** Emits the kept events the old cluster didn't handle, then lets new ones through. */
    public take(handled: readonly string[]): void {
        const skip = new Map<string, number>();
        for (const key of handled) skip.set(key, (skip.get(key) ?? 0) + 1);
        const isHandled = (key: string): boolean => {
            const count = skip.get(key) ?? 0;
            if (count > 0) skip.set(key, count - 1);
            return count > 0;
        };

        const held = this.#held;
        this.open();
        // This connection can be behind the old one, so events that were handled there may still arrive.
        let skipping = false;
        const late = (emission: Emission): boolean => {
            if (emission[0] === Events.Raw) skipping = isHandled(keyOf(emission[1]));
            return !skipping || OWN_EVENTS.has(emission[0]);
        };
        const missed = held.filter(({ key }) => !isHandled(key));
        for (const { emissions } of missed) for (const emission of emissions) this.#emit(emission);
        this.#use(late);
        setTimeout(() => {
            skip.clear();
            if (this.#filter === late) this.#use(null);
        }, LATE_FOR).unref();
    }

    /** Lets events through and remembers them, for the replacement that is starting. */
    public watch(): void {
        const before = this.#filter;
        this.#use((emission) => {
            if (before && !before(emission)) return false;
            if (emission[0] === Events.Raw) {
                const now = Date.now();
                this.#handled.push({ key: keyOf(emission[1]), at: now });
                dropOlder(this.#handled, now - HANDLED_FOR);
            }
            return true;
        });
    }

    /** Stops passing events to the bot and returns the ones it got lately. */
    public release(): string[] {
        this.#use((emission) => OWN_EVENTS.has(emission[0]));
        dropOlder(this.#handled, Date.now() - HANDLED_FOR);
        return this.#handled.map(({ key }) => key);
    }

    /** Emits straight to the bot, past the gate. */
    #emit(emission: Emission): boolean {
        return Reflect.apply(Object.getPrototypeOf(this.#client).emit, this.#client, emission);
    }

    #use(filter: ((emission: Emission) => boolean) | null): void {
        this.#filter = filter;
        // An own property that shadows the prototype's method, so deleting it restores the original.
        if (!filter) Reflect.deleteProperty(this.#client, 'emit');
        else this.#client.emit = ((...emission: Emission) => (filter(emission) ? this.#emit(emission) : true)) as Client['emit'];
    }
}

/** The same for both clusters that receive an event. */
function keyOf(packet: unknown): string {
    const { t, d } = packet as { t: string; d: { id?: string } };
    if (t === 'INTERACTION_CREATE' || t === 'MESSAGE_CREATE') return `${t}:${d.id}`;
    return hash('sha1', JSON.stringify([t, d]));
}

function keyOfEmission([name, subject]: Emission): string | null {
    if (name === Events.InteractionCreate) return `INTERACTION_CREATE:${(subject as { id: string }).id}`;
    if (name === Events.MessageCreate) return `MESSAGE_CREATE:${(subject as { id: string }).id}`;
    return null;
}

function dropOlder(entries: { at: number }[], than: number): void {
    const keep = entries.findIndex(({ at }) => at >= than);
    entries.splice(0, keep === -1 ? entries.length : keep);
}
