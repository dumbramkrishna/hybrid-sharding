import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { createBridge } from 'seedcord-plugin-sharding/bridge';
import { createClusterManager } from 'seedcord-plugin-sharding/manager';

import { launch } from './launch.ts';
import { startTestDiscord } from './testDiscord.ts';

import type { BridgeOptions } from 'seedcord-plugin-sharding/bridge';
import type { TestContext } from 'node:test';

const SECRET = 'a secret for the tests';

/** A bridge and a way to start machines that use it. */
async function setUp(t: TestContext, options: Partial<BridgeOptions> = {}) {
    const discord = await startTestDiscord();
    const settings = { port: 0, host: '127.0.0.1', secret: SECRET, machines: 2, shardsPerClusters: 1, totalShards: 2, ...options };
    let bridge = await createBridge(settings);
    const { port } = bridge;
    t.after(async () => {
        discord.close();
        await bridge.close();
    });
    return {
        discord,
        stopBridge: () => bridge.close(),
        async startBridge(): Promise<void> {
            bridge = await createBridge({ ...settings, port });
        },
        start: (name: string, secret = SECRET) =>
            launch(t, 'manager', { BRIDGE: JSON.stringify({ host: '127.0.0.1', port, secret, name }) }, undefined, discord)
    };
}

type Run = Awaited<ReturnType<typeof launch>>;
const clusters = (run: Run): (number | null)[] => run.seen('ready').map(({ id }) => id);
const untilReady = (run: Run, count: number): Promise<void> =>
    run.until(`${count} clusters`, () => run.seen('ready').length >= count && run.seen('clusterReady').length >= count, 60_000);

/** Asks every cluster from inside a bot and returns the shards that answered. */
async function ask(run: Run): Promise<number[]> {
    const before = run.seen('broadcast').length;
    run.child.send('broadcast');
    await run.until('the answers', () => run.seen('broadcast').length > before);
    return (run.seen('broadcast').at(-1)!.results as { shards: number[] }[]).flatMap(({ shards }) => shards);
}

describe('several machines', { concurrency: true }, () => {
    test('two machines split the shards, take turns to log in, answer each other, and reload', async (t) => {
        const { discord, start } = await setUp(t, { totalShards: 5, shardsPerClusters: 2 });
        const runs = await Promise.all([start('a'), start('b')]);
        await Promise.all(runs.map((run) => run.until('a cluster', () => run.seen('ready').length > 0, 60_000)));
        await runs[0]!.until('every shard', () => discord.open.size === 5, 60_000);
        const [first, second] = runs.sort((x, y) => clusters(x)[0]! - clusters(y)[0]!) as [Run, Run];
        await untilReady(first, 2);

        assert.deepEqual([clusters(first), clusters(second)], [[0, 1], [2]]);
        assert.deepEqual([...first.seen('ready'), ...second.seen('ready')].map(({ primary }) => primary), [true, false, false]);
        const times = discord.identifies.map(({ at }) => at);
        for (const [index, at] of times.entries()) assert.ok(index === 0 || at - times[index - 1]! > 4_500, `login ${index} was too early`);

        assert.deepEqual(await ask(first), [0, 1, 2, 3, 4]);
        assert.deepEqual(await ask(second), [0, 1, 2, 3, 4]);

        second.child.send({});
        await second.until('the reload', () => second.seen('reloaded').length === 1);
        assert.deepEqual(await ask(first), [0, 1, 2, 3, 4]);
        assert.equal(discord.identifies.length, 6);
    });

    test('machines outlive the bridge and keep their shards when it comes back', async (t) => {
        const { discord, start, stopBridge, startBridge } = await setUp(t);
        const [a, b] = await Promise.all([start('a'), start('b')]);
        await Promise.all([untilReady(a, 1), untilReady(b, 1)]);

        await stopBridge();
        await a.until('a to notice', () => /Lost the connection to the bridge/.test(a.output()));
        a.child.send('broadcast');
        await a.until('the error', () => a.seen('broadcastFailed').length === 1);
        assert.match(a.seen('broadcastFailed')[0]!.message, /bridge is offline/);

        // This one connects first and mustn't get shards that are still running.
        const spare = await start('spare');
        await startBridge();
        await sleep(12_000);
        assert.deepEqual(await ask(a), [0, 1]);
        assert.equal(discord.identifies.length, 2, 'nothing logged in again');
        assert.equal(spare.seen('clientReady').length, 0);
    });

    test('a spare machine takes over when another one leaves, and a crashed one gets its shards back', async (t) => {
        const { discord, start } = await setUp(t);
        const [a, b] = await Promise.all([start('a'), start('b')]);
        await Promise.all([untilReady(a, 1), untilReady(b, 1)]);
        const spare = await start('spare');

        // Crashed: the shards stay reserved for the same name, although another machine waits.
        b.child.kill('SIGKILL');
        const again = await start('b');
        await untilReady(again, 1);
        assert.deepEqual(clusters(again), clusters(b));
        assert.equal(spare.seen('clientReady').length, 0);

        a.child.kill('SIGTERM');
        assert.deepEqual(await a.exited, [0, null]);
        await untilReady(spare, 1);
        assert.deepEqual(clusters(spare), clusters(a));
        assert.deepEqual(await ask(spare), [0, 1]);
        await spare.until('the old connections to close', () => discord.open.size === 2);
    });

    test('a machine with the wrong secret gets nothing', async (t) => {
        const { discord, start } = await setUp(t, { machines: 1 });
        const run = await start('stranger', 'not the same secret');
        await run.until('the error', () => /Can't reach the bridge/.test(run.output()));
        await sleep(12_000);
        assert.equal(discord.identifies.length, 0);
        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
    });

    test('options that make no sense are refused', async () => {
        const options = { port: 0, secret: SECRET, machines: 3, shardsPerClusters: 8, totalShards: 16 };
        await assert.rejects(createBridge(options), /too few for 3 machines/);
        await assert.rejects(createBridge({ ...options, secret: 'short' }), /at least 16 characters/);
        await assert.rejects(createBridge({ ...options, machines: 0 }), /machines must be/);
        const bridge = { host: '127.0.0.1', port: 1, secret: SECRET };
        assert.throws(() => createClusterManager(import.meta.filename, { bridge, totalShards: 4 }), /remove it from the manager: totalShards/);
    });
});
