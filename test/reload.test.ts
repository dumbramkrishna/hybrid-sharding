import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { launch } from './launch.ts';

import type { TestDiscord } from './testDiscord.ts';

type Run = Awaited<ReturnType<typeof launch>>;

/** Keeps running commands on every shard. `stop()` resolves with them once no more answers arrive. */
function startCommands(discord: TestDiscord, shards: number) {
    const ids: string[] = [];
    let next = 0;
    const timer = setInterval(() => ids.push(discord.ping(next++ % shards)), 10);
    // A test that fails doesn't stop it.
    timer.unref();
    return {
        ids,
        async stop(): Promise<string[]> {
            clearInterval(timer);
            const answered = (): number => ids.reduce((sum, id) => sum + discord.answers.get(id)!.length, 0);
            let before: number;
            do {
                before = answered();
                await sleep(1500);
            } while (answered() > before);
            return ids;
        }
    };
}

function assertAnsweredOnce({ discord, output }: Run, ids: string[]): void {
    const count = (wanted: (answers: string[]) => boolean): number => ids.filter((id) => wanted(discord.answers.get(id)!)).length;
    const result = { lost: count((a) => a.length === 0), twice: count((a) => a.length > 1) };
    assert.deepEqual(result, { lost: 0, twice: 0 }, `of ${ids.length} commands\n${output()}`);
}

/** The processes that answered these commands. */
const answeredBy = ({ discord }: Run, ids: string[]): Set<string> => new Set(ids.flatMap((id) => discord.answers.get(id)!));
const isRunning = (pid: number): boolean => {
    try {
        return process.kill(pid, 0);
    } catch {
        return false;
    }
};

/** A cluster prints `ready` itself, which can come before or after the manager hears about it. */
const untilReady = (run: Run, clusters: number): Promise<void> =>
    run.until(`${clusters} clusters to be ready`, () => ['ready', 'clusterReady'].every((event) => run.seen(event).length >= clusters));

async function launchClusters(t: Parameters<typeof launch>[0], clusters: number, env = {}, discord = {}, perCluster = 1): Promise<Run> {
    const size = { SHARDS: String(clusters * perCluster), PER_CLUSTER: String(perCluster) };
    const run = await launch(t, 'manager', { ...size, ...env }, discord);
    await untilReady(run, clusters);
    return run;
}

describe('rolling reload', { concurrency: true }, () => {
    for (const [name, lags] of [
        ['', []],
        [' when the replacement gets events later', [0, 400]],
        [' when the old cluster gets events later', [400, 0]]
    ] as const) {
        test(`every command is answered once${name}`, async (t) => {
            const run = await launchClusters(t, 2, {}, { lags: [...lags] });
            const before = run.seen('ready').map(({ pid }) => pid);
            const commands = startCommands(run.discord, 2);
            await sleep(500);

            run.child.send({ delay: 500 });
            await run.until('the reload', () => run.seen('reloaded').length === 1);
            const reloadedAt = commands.ids.length;
            await sleep(500);
            const ids = await commands.stop();

            assertAnsweredOnce(run, ids);
            const after = run.seen('ready').slice(2).map(({ pid }) => pid);
            assert.equal(after.length, 2);
            assert.deepEqual(answeredBy(run, ids.slice(reloadedAt)), new Set(after.map(String)), 'only the new clusters answer now');
            assert.deepEqual(run.seen('stopped').map(({ pid }) => pid), before, 'the old clusters shut down cleanly');
            assert.equal(run.discord.open.size, 2);
            assert.deepEqual(run.seen('ready').map(({ id, primary }) => [id, primary]), [[0, true], [1, false], [0, true], [1, false]]);
        });
    }

    // Its first shard is connected for over 10 seconds before the last one, so most of what it keeps is old.
    test('a replacement with several shards answers nothing again', async (t) => {
        const run = await launchClusters(t, 1, {}, {}, 3);
        const commands = startCommands(run.discord, 3);
        run.child.send({});
        await run.until('the reload', () => run.seen('reloaded').length === 1);
        await sleep(200);
        assertAnsweredOnce(run, await commands.stop());
    });

    test('a replacement that fails leaves the old cluster running', async (t) => {
        const flag = join(tmpdir(), `hybrid-sharding-broken-${process.pid}`);
        t.after(() => rmSync(flag, { force: true }));
        const run = await launchClusters(t, 2, { BROKEN_IF: flag });
        const [first] = run.seen('ready');
        const commands = startCommands(run.discord, 2);

        writeFileSync(flag, '');
        run.child.send({ delay: 0 });
        await run.until('the reload to fail', () => run.seen('reloadFailed').length === 1);
        assert.match(run.seen('reloadFailed')[0]!.message, /Cluster 0 wasn't replaced.*stopped before it was ready/);
        assert.equal(run.seen('broken').length, 1, 'the replacement was not restarted');
        assert.equal(run.seen('stopped').length, 0);

        // The next one works, once the bot does.
        rmSync(flag);
        run.child.send({ delay: 0 });
        await run.until('the second reload', () => run.seen('reloaded').length === 1);
        assertAnsweredOnce(run, await commands.stop());
        assert.ok(!isRunning(first!.pid));
    });

    for (const frozen of [false, true]) {
        test(`a replacement that dies while ${frozen ? 'a frozen' : 'the old'} cluster lets go doesn't leave the shards offline`, async (t) => {
            const run = await launchClusters(t, 1);
            run.child.send({});
            await run.until('the replacement', () => run.seen('clientReady').length === 2);
            const [old, replacement] = run.seen('clientReady').map(({ pid }) => pid);
            // Stopped, the old cluster can't answer before the replacement is dead.
            process.kill(old!, 'SIGSTOP');
            await sleep(3500);
            process.kill(replacement!, 'SIGKILL');
            await sleep(200);
            if (!frozen) process.kill(old!, 'SIGCONT');

            await run.until('the reload to fail', () => run.seen('reloadFailed').length === 1);
            await run.until('a cluster', () => run.discord.open.size === 1 && run.seen('ready').length === (frozen ? 2 : 1));
            const commands = startCommands(run.discord, 1);
            await sleep(300);
            assertAnsweredOnce(run, await commands.stop());

            run.child.send({});
            await run.until('the next reload', () => run.seen('reloaded').length === 1);
        });
    }

    for (const [when, wait] of [['early', 0], ['right before the handover', 1700]] as const) {
        test(`an old cluster that crashes ${when} makes nothing run twice`, async (t) => {
            const run = await launchClusters(t, 1);
            const commands = startCommands(run.discord, 1);
            run.child.send({});
            await run.until('the replacement', () => run.seen('clientReady').length === 2);
            await sleep(wait);
            process.kill(run.seen('ready')[0]!.pid, 'SIGKILL');
            const crashedAt = commands.ids.length;
            await run.until('the reload', () => run.seen('reloaded').length === 1);
            assert.doesNotMatch(run.output(), /Shutdown deadline/, 'the restarted cluster stops by itself');
            await sleep(300);
            const ids = await commands.stop();

            const twice = ids.filter((id) => run.discord.answers.get(id)!.length > 1);
            assert.equal(twice.length, 0, `of ${ids.length} commands\n${run.output()}`);
            // As in any crash, what it was working on is lost, and what came before the manager noticed.
            assertAnsweredOnce(run, ids.slice(crashedAt + 50));
            assert.equal(run.discord.open.size, 1);
        });
    }

    test('a frozen cluster is replaced', async (t) => {
        const run = await launchClusters(t, 1);
        const [frozen] = run.seen('ready');
        // Asking for the number of logins left needs an awake cluster, so freeze it after that.
        run.child.send({});
        await run.until('the replacement to log in', () => run.discord.identifies.length === 2);
        process.kill(frozen!.pid, 'SIGSTOP');
        await run.until('the reload', () => run.seen('reloaded').length === 1);
        assert.ok(!isRunning(frozen!.pid));
        const commands = startCommands(run.discord, 1);
        await sleep(200);
        assertAnsweredOnce(run, await commands.stop());
    });

    test('a reload only starts with enough logins left, and only once', async (t) => {
        const run = await launchClusters(t, 2, {}, { logins: 1 });
        run.child.send({});
        run.child.send({});
        await run.until('both reloads to fail', () => run.seen('reloadFailed').length === 2);
        assert.deepEqual(run.seen('reloadFailed').map(({ message }) => message), [
            'A reload is already running.',
            'A reload needs 2 logins, and Discord allows 1 more today.'
        ]);
        assert.equal(run.discord.identifies.length, 2);
    });

    for (const [when, event] of [['logs in', 'login'], ['waits for the handover', 'clientReady']] as const) {
        for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
            test(`${signal} to the manager while a replacement ${when} stops every cluster cleanly`, async (t) => {
                // With 3 shards a replacement takes 10 seconds to log in.
                const run = await launchClusters(t, 1, {}, {}, event === 'login' ? 3 : 1);
                const logins = run.discord.identifies.length;
                run.child.send({});
                await run.until('the replacement', () =>
                    event === 'login' ? run.discord.identifies.length > logins : run.seen('clientReady').length === 2
                );
                await sleep(500);
                run.child.kill(signal);
                await run.exited;
                await run.until('both clusters to stop', () => run.seen('stopped').length === 2);
                await run.until('their shards to close', () => run.discord.open.size === 0);
                assert.doesNotMatch(run.output(), /Shutdown deadline/);
                if (event === 'login') assert.equal(run.discord.identifies.length, logins + 1, 'no more shards logged in');
            });
        }
    }

    // A second signal makes seedcord stop at once, which loses the commands it's still working on.
    test('stopping the manager while an old cluster shuts down signals that one only once', async (t) => {
        const run = await launchClusters(t, 1);
        run.child.send({});
        await run.until('the old cluster to shut down', () => run.seen('stopping').length === 1);
        await untilReady(run, 2);
        run.child.kill('SIGTERM');
        assert.deepEqual(await run.exited, [0, null]);
        const pids = (event: string): number[] => run.seen(event).map(({ pid }) => pid).sort();
        assert.deepEqual(pids('stopped'), pids('ready'), run.output());
    });

    test('SIGUSR2 reloads, a new cluster gets a free port, and a crash afterwards restarts it', async (t) => {
        const base = 20_000 + (process.pid % 20_000);
        const run = await launchClusters(t, 1, { BASE_PORT: String(base) });
        run.child.kill('SIGUSR2');
        await untilReady(run, 2);
        assert.deepEqual(run.seen('ready').map(({ port }) => port), [base, base + 1]);
        await run.until('the old cluster to stop', () => run.discord.open.size === 1);

        process.kill(run.seen('ready')[1]!.pid, 'SIGKILL');
        await untilReady(run, 3);
        const commands = startCommands(run.discord, 1);
        await sleep(200);
        assertAnsweredOnce(run, await commands.stop());
    });
});
