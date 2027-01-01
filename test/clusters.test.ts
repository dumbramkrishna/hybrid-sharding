import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { launch } from './launch.ts';

import type { TestDiscord } from './testDiscord.ts';

const deploys = (discord: TestDiscord) => discord.requests.filter((line) => line.startsWith('PUT') && line.includes('/commands'));

describe('hybrid sharding', { concurrency: true }, () => {
    test('clusters split the shards, talk to each other, and stop cleanly', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '1', BROADCAST: '1' });
        await run.until('both clusters and a broadcast', () => run.seen('broadcast').length === 1 && ['ready', 'clusterReady'].every((event) => run.seen(event).length === 2));

        assert.deepEqual(run.discord.identifies.map(({ shard, total }) => [shard, total]), [[0, 2], [1, 2]]);
        assert.deepEqual(run.seen('ready').map(({ id, primary }) => [id, primary]), [[0, true], [1, false]]);
        assert.deepEqual(run.seen('broadcast')[0]!.results, [{ shards: [0], sum: 3 }, { shards: [1], sum: 3 }]);

        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
        assert.equal(run.seen('stopped').length, 2, run.output());
        assert.equal(run.seen('ready').length, 2, 'no cluster respawned');
        assert.equal(run.discord.open.size, 0);
    });

    test('three shards in one cluster start with the plugin', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '3', PER_CLUSTER: '3' });
        await run.until('the cluster', () => run.seen('clusterReady').length === 1 && run.seen('ready').length === 1);
        const [first, , third] = run.discord.identifies;
        assert.ok(third!.at - first!.at > 9_000, 'the logins were paced');
        assert.equal(run.discord.identifies.length, 3, 'no shard logged in twice');
        assert.deepEqual(run.seen('clientReady').map(({ shards }) => shards), [3], 'clientReady fired once');
    });

    test('loginTimeout stops a cluster whose shards are too slow', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '2', RESPAWN: 'off', PLUGIN_OPTIONS: '{"loginTimeout":2000}' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0]!.message, /didn't connect within 2000ms/);
        await run.until('the shards to close', () => run.discord.open.size === 0);
    });

    // If this starts failing, seedcord's login limit changed and src/earlyLogin.ts may not be needed.
    test('three shards in one cluster time out without the plugin', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '3', PER_CLUSTER: '3', PLUGIN: 'off', RESPAWN: 'off' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0]!.message, /bot-initialization.*timed out/);
    });

    test('a cluster shuts down when its manager dies', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '1', PER_CLUSTER: '1' });
        await run.until('the cluster', () => run.seen('clusterReady').length === 1 && run.seen('ready').length === 1);
        run.child.kill('SIGKILL');
        await run.until('the orphan to stop', () => run.discord.open.size === 0);
    });

    test('a cluster whose manager dies while it logs in connects no more shards', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '3', PER_CLUSTER: '3' });
        await run.until('the first login', () => run.discord.identifies.length === 1);
        run.child.kill('SIGKILL');
        await run.until('the orphan to stop', () => run.seen('stopped').length === 1 && run.discord.open.size === 0);
        assert.equal(run.discord.identifies.length, 1);
    });

    test('forgetting shardOptions() stops the cluster before login', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '2', SPREAD: 'off', RESPAWN: 'off' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0]!.message, /shardOptions\(\)/);
        assert.equal(run.discord.identifies.length, 0);
    });

    test('the bot runs without a manager', async (t) => {
        const run = await launch(t, 'bot', { BROADCAST: '0' });
        await run.until('a broadcast', () => run.seen('broadcast').length === 1);
        assert.deepEqual(run.seen('broadcast')[0]!.results, [{ shards: [0], sum: 3 }]);
        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
    });

    test('a bad option is rejected', async (t) => {
        const run = await launch(t, 'bot', { PLUGIN_OPTIONS: '{"loginTimeout":0}' });
        assert.notEqual((await run.exited)[0], 0);
        assert.match(run.output(), /loginTimeout must be a positive number/i);
    });
});
