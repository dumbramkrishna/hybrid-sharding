import { Events } from 'discord.js';

import type { EventGate } from './eventGate';
import type { Client } from 'discord.js';

/**
 * Connects the client's shards before seedcord logs in.
 *
 * seedcord 1.0 gives its login 10 seconds and has no setting for it. discord.js is only ready
 * once every shard has connected, and Discord normally lets one shard identify every 5 seconds, so a
 * cluster of three shards could never start. A plugin's `init()` can take as long as it asks for, so the
 * shards connect there.
 *
 * Until seedcord calls `client.login()`, the client holds back every event it would emit. That call
 * then emits them in order and returns, so seedcord sees a normal, fast login and misses nothing.
 *
 * It gives up when `stop` aborts. With `standby`, the login only emits what seedcord needs to start. The gate keeps the rest.
 */
export async function connectEarly(
    client: Client,
    gate: EventGate,
    token: string,
    { timeout, standby, stop }: { timeout: number; standby: boolean; stop: AbortSignal }
): Promise<void> {
    stop.throwIfAborted();
    const held: unknown[][] = [];
    const ready = Promise.withResolvers<void>();

    const login = client.login.bind(client);
    // Own properties that shadow the prototype's methods, so deleting them restores the originals.
    const restoreLogin = (): boolean => Reflect.deleteProperty(client, 'login');
    gate.hold((emission) => {
        held.push(emission);
        if (emission[0] === Events.ClientReady) ready.resolve();
    }, standby);
    client.login = async () => {
        restoreLogin();
        if (standby) gate.standBy();
        else gate.open();
        for (const emission of held) Reflect.apply(client.emit, client, emission);
        return token;
    };

    const timer = setTimeout(() => {
        ready.reject(new Error(`This cluster's shards didn't connect within ${timeout}ms. Raise loginTimeout if they need longer.`));
    }, timeout);
    const onStop = (): void => ready.reject(stop.reason);
    stop.addEventListener('abort', onStop);
    try {
        await Promise.all([login(token), ready.promise]);
    } catch (error) {
        restoreLogin();
        gate.open();
        await client.destroy();
        throw error;
    } finally {
        clearTimeout(timer);
        stop.removeEventListener('abort', onStop);
    }
}
