import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';
import { HybridSharding, shardOptions } from '@dumbramkrishna/hybrid-sharding';

const { FAKE_API, PLUGIN = 'on', SPREAD = 'on', PLUGIN_OPTIONS = '{}' } = process.env;

const bot = new Seedcord({
    bot: {
        clientOptions: {
            intents: [GatewayIntentBits.Guilds],
            rest: { api: FAKE_API },
            ...(SPREAD === 'on' ? shardOptions() : {})
        }
    },
    server: { port: false },
    logger: { file: false }
});
if (PLUGIN === 'on') bot.attach('sharding', HybridSharding, JSON.parse(PLUGIN_OPTIONS));

const say = (event, data) => console.log(`@@${JSON.stringify({ event, pid: process.pid, ...data })}`);
bot.bot.client.on('clientReady', (client) => say('clientReady', { shards: client.ws.shards.size }));
bot.shutdown.addTask(1, 'say-stopping', async () => say('stopping'));
bot.shutdown.addTask(2, 'slow-drain', () => new Promise((resolve) => setTimeout(resolve, 1000)));
bot.shutdown.addTask(3, 'say-stopped', async () => say('stopped'));

try {
    await bot.start();
} catch (error) {
    say('failed', { message: String(error.errors?.[0] ?? error) });
    process.exit(1);
}
say('ready', { primary: bot.sharding?.isPrimary, id: bot.sharding?.info?.id ?? null });

if (process.env.BROADCAST && (bot.sharding.info?.id ?? 0) === Number(process.env.BROADCAST)) {
    const results = await bot.sharding.broadcastEval(
        (client, { add }) => ({ shards: [...client.ws.shards.keys()], sum: 1 + add }),
        { context: { add: 2 } }
    );
    say('broadcast', { results });
}
