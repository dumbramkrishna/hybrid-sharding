import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startFakeDiscord } from './fakeDiscord.mjs';

// Shaped like a real token, which seedcord checks, but built here so it's plainly not one.
const TOKEN = [Buffer.from('100000000000000000').toString('base64url'), 'x'.repeat(6), 'x'.repeat(38)].join('.');

async function launch(t, script, env) {
    const discord = await startFakeDiscord();
    const child = spawn(process.execPath, [fileURLToPath(new URL(`fixtures/${script}.mjs`, import.meta.url))], {
        env: { ...process.env, DISCORD_BOT_TOKEN: TOKEN, FAKE_API: discord.api, ...env },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    const exited = once(child, 'exit');
    const events = [];
    let output = '';
    const read = (chunk) => {
        output += chunk;
        events.splice(0, events.length, ...[...output.matchAll(/^@@(.+)$/gm)].map(([, json]) => JSON.parse(json)));
    };
    child.stdout.setEncoding('utf8').on('data', read);
    child.stderr.setEncoding('utf8').on('data', read);

    const seen = (event) => events.filter((entry) => entry.event === event);
    const until = async (what, check, ms = 40_000) => {
        const deadline = Date.now() + ms;
        while (!check()) {
            if (what !== 'the failure' && seen('failed').length > 0) assert.fail(`The bot failed before ${what}\n${output}`);
            if (Date.now() > deadline) assert.fail(`Timed out waiting for ${what}\n${output}`);
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
    };
    t.after(() => {
        for (const pid of new Set(events.map((entry) => entry.pid).filter(Boolean))) {
            try {
                process.kill(pid, 'SIGKILL');
            } catch {}
        }
        if (child.exitCode === null) child.kill('SIGKILL');
        discord.close();
    });
    return { discord, child, exited, seen, until, output: () => output };
}

const deploys = (discord) => discord.requests.filter((line) => line.startsWith('PUT') && line.includes('/commands'));

describe('hybrid sharding', { concurrency: true }, () => {
    test('clusters split the shards, talk to each other, and stop cleanly', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '1', BROADCAST: '1' });
        await run.until('both clusters and a broadcast', () => run.seen('broadcast').length === 1 && run.seen('clusterReady').length === 2);

        assert.deepEqual(run.discord.identifies.map(({ shard, total }) => [shard, total]), [[0, 2], [1, 2]]);
        assert.deepEqual(run.seen('ready').map(({ id, primary }) => [id, primary]), [[0, true], [1, false]]);
        assert.deepEqual(run.seen('broadcast')[0].results, [{ shards: [0], sum: 3 }, { shards: [1], sum: 3 }]);

        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
        assert.equal(run.seen('stopped').length, 2, run.output());
        assert.equal(run.seen('ready').length, 2, 'no cluster respawned');
        assert.equal(run.discord.open.size, 0);
    });

    test('three shards in one cluster start with the plugin', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '3', PER_CLUSTER: '3' });
        await run.until('the cluster', () => run.seen('clusterReady').length === 1);
        const [first, , third] = run.discord.identifies;
        assert.ok(third.at - first.at > 9_000, 'the logins were paced');
        assert.equal(run.discord.identifies.length, 3, 'no shard logged in twice');
        assert.deepEqual(run.seen('clientReady').map(({ shards }) => shards), [3], 'clientReady fired once');
    });

    test('loginTimeout stops a cluster whose shards are too slow', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '2', RESPAWN: 'off', PLUGIN_OPTIONS: '{"loginTimeout":2000}' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0].message, /didn't connect within 2000ms/);
        await run.until('the shards to close', () => run.discord.open.size === 0);
    });

    // If this starts failing, seedcord's login limit changed and src/earlyLogin.ts may not be needed.
    test('three shards in one cluster time out without the plugin', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '3', PER_CLUSTER: '3', PLUGIN: 'off', RESPAWN: 'off' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0].message, /bot-initialization.*timed out/);
    });

    test('a cluster shuts down when its manager dies', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '1', PER_CLUSTER: '1' });
        await run.until('the cluster', () => run.seen('clusterReady').length === 1);
        run.child.kill('SIGKILL');
        await run.until('the orphan to stop', () => run.discord.open.size === 0);
    });

    test('forgetting shardOptions() stops the cluster before login', async (t) => {
        const run = await launch(t, 'manager', { SHARDS: '2', PER_CLUSTER: '2', SPREAD: 'off', RESPAWN: 'off' });
        await run.until('the failure', () => run.seen('failed').length === 1);
        assert.match(run.seen('failed')[0].message, /shardOptions\(\)/);
        assert.equal(run.discord.identifies.length, 0);
    });

    test('the bot runs without a manager', async (t) => {
        const run = await launch(t, 'bot', { BROADCAST: '0' });
        await run.until('a broadcast', () => run.seen('broadcast').length === 1);
        assert.deepEqual(run.seen('broadcast')[0].results, [{ shards: [0], sum: 3 }]);
        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
    });

    test('a bad option is rejected', async (t) => {
        const run = await launch(t, 'bot', { PLUGIN_OPTIONS: '{"loginTimeout":0}' });
        assert.notEqual((await run.exited)[0], 0);
        assert.match(run.output(), /loginTimeout must be a positive number/i);
    });
});
