import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { clusterPort, HybridSharding, shardOptions } from 'seedcord-plugin-sharding';
import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';

const { DISCORD_API, BROKEN_IF = '', PLUGIN = 'on', SPREAD = 'on', PLUGIN_OPTIONS = '{}', BASE_PORT } = process.env;

const say = (event: string, data: object = {}): void => console.log(`@@${JSON.stringify({ event, pid: process.pid, ...data })}`);
if (existsSync(BROKEN_IF)) {
    say('broken');
    process.exit(1);
}

const host = new Seedcord({
    bot: {
        clientOptions: {
            intents: [GatewayIntentBits.Guilds],
            rest: { api: DISCORD_API },
            ...(SPREAD === 'on' ? shardOptions() : {})
        },
        interactions: { path: resolve(import.meta.dirname, 'handlers') }
    },
    server: { port: BASE_PORT ? clusterPort(Number(BASE_PORT)) : false },
    logger: { file: false }
});
const bot = PLUGIN === 'on' ? host.attach('sharding', HybridSharding, JSON.parse(PLUGIN_OPTIONS)) : (host as never);

bot.bot.client.on('clientReady', (client) => say('clientReady', { shards: client.ws.shards.size }));
bot.shutdown.addTask(1, 'say-stopping', async () => say('stopping'));
bot.shutdown.addTask(2, 'slow-drain', () => new Promise((done) => setTimeout(done, 1000)));
bot.shutdown.addTask(3, 'say-stopped', async () => say('stopped'));

try {
    await bot.start();
} catch (error) {
    say('failed', { message: String((error as AggregateError).errors?.[0] ?? error) });
    process.exit(1);
}
const { info, isPrimary } = bot.sharding;
say('ready', { primary: isPrimary, id: info?.id ?? null, port: BASE_PORT ? clusterPort(Number(BASE_PORT)) : null });

async function broadcast(): Promise<void> {
    const results = await bot.sharding.broadcastEval(
        (client, { add }) => ({ shards: [...client.ws.shards.keys()], sum: 1 + add }),
        { context: { add: 2 } }
    );
    say('broadcast', { results });
}
if (process.env.BROADCAST && (info?.id ?? 0) === Number(process.env.BROADCAST)) await broadcast();
process.on('message', (message) => {
    if (message === 'broadcast') broadcast().catch((error: Error) => say('broadcastFailed', { message: error.message }));
});
