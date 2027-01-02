import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

import { startTestDiscord } from './testDiscord.ts';

import type { TestDiscord } from './testDiscord.ts';
import type { TestContext } from 'node:test';

// Shaped like a real token, which seedcord checks, but built here so it's plainly not one.
const TOKEN = [Buffer.from('100000000000000000').toString('base64url'), 'x'.repeat(6), 'x'.repeat(38)].join('.');

/** What a fixture printed. Each event has some of these. */
export interface Said {
    event: string;
    pid: number;
    id: number | null;
    message: string;
    port: number;
    primary: boolean;
    results: unknown[];
    shards: number;
}

/** Runs a fixture and stops everything after the test. It gets its own test Discord server, unless it shares one. */
export async function launch(
    t: TestContext,
    script: 'bot' | 'manager',
    env: Record<string, string>,
    discordOptions?: Parameters<typeof startTestDiscord>[0],
    shared?: TestDiscord
) {
    const discord = shared ?? (await startTestDiscord(discordOptions));
    const child = spawn(process.execPath, [fileURLToPath(new URL(`fixtures/${script}.ts`, import.meta.url))], {
        env: { ...process.env, DISCORD_BOT_TOKEN: TOKEN, DISCORD_API: discord.api, ...env },
        // The bot would take the channel as a sign that a manager started it.
        stdio: ['ignore', 'pipe', 'pipe', ...(script === 'manager' ? (['ipc'] as const) : [])]
    });
    const exited = once(child, 'exit');
    const events: Said[] = [];
    let output = '';
    const read = (chunk: string): void => {
        output += chunk;
        events.splice(0, events.length, ...[...output.matchAll(/^@@(.+)$/gm)].map(([, json]) => JSON.parse(json!) as Said));
    };
    child.stdout!.setEncoding('utf8').on('data', read);
    child.stderr!.setEncoding('utf8').on('data', read);

    const seen = (event: string): Said[] => events.filter((entry) => entry.event === event);
    const until = async (what: string, check: () => boolean, ms = 40_000): Promise<void> => {
        const deadline = Date.now() + ms;
        while (!check()) {
            if (what !== 'the failure' && seen('failed').length > 0) assert.fail(`The bot failed before ${what}\n${output}`);
            if (Date.now() > deadline) assert.fail(`Timed out waiting for ${what}\n${output}`);
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
    };
    t.after(() => {
        for (const pid of new Set(events.map((entry) => entry.pid).filter(Boolean))) {
            try {
                process.kill(pid, 'SIGKILL');
            } catch {}
        }
        if (child.exitCode === null) child.kill('SIGKILL');
        if (!shared) discord.close();
    });
    return { discord, child, exited, seen, until, output: (): string => output };
}
