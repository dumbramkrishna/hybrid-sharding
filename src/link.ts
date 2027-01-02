import { scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline';

import type { Duplex } from 'node:stream';
import type { TlsOptions } from 'node:tls';

const PING_EVERY = 5_000;
/** How long the other side may be silent before the connection counts as dead. */
const SILENT_FOR = 15_000;

/** TLS with a key that both sides derive from the secret, so neither needs a certificate. */
export const TLS: Pick<TlsOptions, 'ciphers' | 'maxVersion' | 'minVersion'> = {
    ciphers: 'ECDHE-PSK-CHACHA20-POLY1305',
    minVersion: 'TLSv1.2',
    maxVersion: 'TLSv1.2'
};

export function keyFrom(secret: string): Buffer {
    if (typeof secret !== 'string' || secret.length < 16) throw new Error('The bridge secret needs at least 16 characters.');
    return scryptSync(secret, 'seedcord-plugin-sharding', 32);
}

/** The connection ended before an answer came. */
export class LinkClosed extends Error {
    public constructor() {
        super('The connection to the bridge closed.');
    }
}

type Frame =
    | { type: 'ping' }
    | { type: 'send'; name: string; body: unknown }
    | { type: 'request'; id: number; name: string; body: unknown }
    | { type: 'answer'; id: number; body?: unknown; error?: string };

export type Handler = (name: string, body: never) => unknown;

/** One connection between a machine and the bridge: one JSON value per line, with answers to requests. */
export class Link {
    readonly #socket: Duplex;
    readonly #waiting = new Map<number, { resolve: (body: never) => void; reject: (error: Error) => void }>();
    #lastId = 0;
    #heardAt = Date.now();
    #isOpen = true;

    /** Resolves when the connection has ended, for whatever reason. */
    public readonly closed: Promise<void>;

    public constructor(socket: Duplex, handle: Handler) {
        this.#socket = socket;
        const { promise, resolve } = Promise.withResolvers<void>();
        this.closed = promise;

        const timer = setInterval(() => {
            if (Date.now() - this.#heardAt > SILENT_FOR) socket.destroy();
            else this.#write({ type: 'ping' });
        }, PING_EVERY);
        socket.on('error', () => socket.destroy());
        socket.once('close', () => {
            this.#isOpen = false;
            clearInterval(timer);
            for (const { reject } of this.#waiting.values()) reject(new LinkClosed());
            this.#waiting.clear();
            resolve();
        });
        createInterface({ input: socket }).on('line', (line) => {
            this.#heardAt = Date.now();
            try {
                this.#read(JSON.parse(line) as Frame, handle);
            } catch {
                socket.destroy();
            }
        });
    }

    public get isOpen(): boolean {
        return this.#isOpen;
    }

    public send(name: string, body: unknown = null): void {
        this.#write({ type: 'send', name, body });
    }

    public async request<Result>(name: string, body: unknown): Promise<Result> {
        if (!this.#isOpen) throw new LinkClosed();
        const id = ++this.#lastId;
        const { promise, resolve, reject } = Promise.withResolvers<Result>();
        this.#waiting.set(id, { resolve, reject });
        this.#write({ type: 'request', id, name, body });
        return promise;
    }

    /** Ends the connection after everything that was sent. */
    public end(): void {
        this.#socket.end();
    }

    #read(frame: Frame, handle: Handler): void {
        if (frame.type === 'send') handle(frame.name, frame.body as never);
        else if (frame.type === 'request') void this.#answer(frame.id, async () => handle(frame.name, frame.body as never));
        else if (frame.type === 'answer') {
            const waiting = this.#waiting.get(frame.id);
            this.#waiting.delete(frame.id);
            if (frame.error === undefined) waiting?.resolve(frame.body as never);
            else waiting?.reject(new Error(frame.error));
        }
    }

    async #answer(id: number, work: () => Promise<unknown>): Promise<void> {
        try {
            this.#write({ type: 'answer', id, body: (await work()) ?? null });
        } catch (error) {
            this.#write({ type: 'answer', id, error: error instanceof Error ? error.message : String(error) });
        }
    }

    #write(frame: Frame): void {
        if (this.#isOpen && this.#socket.writable) this.#socket.write(`${JSON.stringify(frame)}\n`);
    }
}
