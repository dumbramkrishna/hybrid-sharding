import { Events } from 'discord.js';

import type { Client } from 'discord.js';

/**
 * Connects the client's shards before seedcord logs in.
 *
 * seedcord 1.0.0-rc.1 gives its login 10 seconds and has no setting for it. discord.js is only ready
 * once every shard has connected, and Discord normally lets one shard identify every 5 seconds, so a
 * cluster of three shards could never start. A plugin's `init()` can take as long as it asks for, so the
 * shards connect there.
 *
 * Until seedcord calls `client.login()`, the client holds back every event it would emit. That call
 * then emits them in order and returns, so seedcord sees a normal, fast login and misses nothing.
 */
export async function connectEarly(client: Client, token: string, timeout: number): Promise<void> {
    const held: unknown[][] = [];
    const ready = Promise.withResolvers<void>();

    // Own properties that shadow the prototype's methods, so deleting them restores the originals.
    const restore = (): void => {
        Reflect.deleteProperty(client, 'emit');
        Reflect.deleteProperty(client, 'login');
    };
    const login = client.login.bind(client);
    client.emit = ((...event: unknown[]) => {
        held.push(event);
        if (event[0] === Events.ClientReady) ready.resolve();
        return true;
    }) as typeof client.emit;
    client.login = async () => {
        restore();
        for (const event of held) Reflect.apply(client.emit, client, event);
        return token;
    };

    const timer = setTimeout(() => {
        ready.reject(new Error(`This cluster's shards didn't connect within ${timeout}ms. Raise loginTimeout if they need longer.`));
    }, timeout);
    try {
        await Promise.all([login(token), ready.promise]);
    } catch (error) {
        restore();
        await client.destroy();
        throw error;
    } finally {
        clearTimeout(timer);
    }
}
