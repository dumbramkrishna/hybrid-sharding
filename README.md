<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/dumbramkrishna/hybrid-sharding/main/assets/wordmark-dark.svg" />
    <img src="https://raw.githubusercontent.com/dumbramkrishna/hybrid-sharding/main/assets/wordmark-light.svg" alt="hybrid sharding" width="520" />
  </picture>
</div>

<div align="center">
  <h3>Slice your seedcord bot into clusters of shards</h3>
  <a href="https://dumbramkrishna.github.io/hybrid-sharding/">Docs</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#talk-to-every-cluster">Usage</a> ·
  <a href="#options">Options</a> ·
  <a href="https://dumbramkrishna.github.io/hybrid-sharding/changelog">Changelog</a> ·
  <a href="https://seedcord.org/guide/">seedcord guide</a>
</div>

<br />

<div align="center">

[![CI](https://github.com/dumbramkrishna/hybrid-sharding/actions/workflows/ci.yml/badge.svg)](https://github.com/dumbramkrishna/hybrid-sharding/actions/workflows/ci.yml) [![seedcord](https://img.shields.io/badge/seedcord-1.x-c8341f?style=flat-square&labelColor=1f1f1f)](https://seedcord.org) [![node](https://img.shields.io/badge/node-24%20%7C%2026-4d7d33?style=flat-square&labelColor=1f1f1f)](https://nodejs.org) [![license](https://img.shields.io/badge/license-MIT-f8f6e8?style=flat-square&labelColor=1f1f1f)](LICENSE)

</div>

A big Discord bot has to split its servers across several connections, called shards. Hybrid sharding runs a few shards in each process, so you use more than one CPU core without paying for a whole process per shard.

This plugin brings that to [seedcord](https://seedcord.org) gateway bots, using [discord-hybrid-sharding](https://github.com/meister03/discord-hybrid-sharding) underneath.

```mermaid
flowchart LR
    M[Cluster manager] --> A[Cluster 0<br/>your bot]
    M --> B[Cluster 1<br/>your bot]
    A --> S0([shard 0]) & S1([shard 1]) & S2([shard 2])
    B --> S3([shard 3]) & S4([shard 4]) & S5([shard 5])
```

- **Any number of shards per cluster.** On its own, seedcord stops a process whose shards take over 10 seconds to connect, which usually means three or more.
- **Ask every cluster at once.** `broadcastEval` is typed, and it also works when you run the bot without clusters.
- **Updates without downtime.** A rolling reload swaps clusters one at a time, and the old one keeps answering until the new one takes over.
- **Several machines.** A small bridge splits your shards over them, and a spare takes over when one fails.
- **Clean shutdowns.** Each cluster finishes its work before it stops, even if the manager crashes.
- **Same bot in development.** `seedcord dev` runs it as one normal process.

Discord requires sharding at 2,500 servers. Well below that, you don't need this plugin.

## Install

```sh
pnpm add seedcord-plugin-sharding
```

You need a bot on `@seedcord/gateway` 1.0 or later with discord.js 14, running on Node. `@seedcord/http` bots don't have shards.

## Quick start

### 1. Attach the plugin

Add `shardOptions()` to your client options and attach the plugin:

```ts
// src/bot.ts
import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';
import { clusterPort, HybridSharding, shardOptions } from 'seedcord-plugin-sharding';

const seedcord = new Seedcord({
    bot: {
        clientOptions: {
            intents: [GatewayIntentBits.Guilds],
            ...shardOptions()
        },
        interactions: { path: './handlers' },
        commands: { path: './commands' }
    },
    // Each cluster is its own process, so each one needs its own port.
    server: { port: clusterPort(3000) }
});

export default seedcord.attach('sharding', HybridSharding);
```

### 2. Write a manager

Put it next to `package.json`, outside `src`, so `seedcord build` leaves it alone:

```ts
// cluster.ts
import { createClusterManager } from 'seedcord-plugin-sharding/manager';

const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8,
    execArgv: ['--enable-source-maps']
});

manager.on('clusterReady', (cluster) => console.log(`Cluster ${cluster.id} is ready`));
await manager.spawn();
```

### 3. Build and run

Start the manager in place of the bot:

```sh
pnpm seedcord codegen
pnpm seedcord build
node --env-file=.env cluster.ts
```

`seedcord dev` still runs the bot directly, as one process without clusters.

## Talk to every cluster

`this.core.sharding` is the plugin, under the key you attached it with.

```ts
const counts = await this.core.sharding.broadcastEval((client) => client.guilds.cache.size);
const servers = counts.reduce((sum, count) => sum + count, 0);
```

The function is sent to the other clusters as source text, so it can't use imports or variables from outside itself. Pass values through `context`:

```ts
const found = await this.core.sharding.broadcastEval(
    (client, { id }) => client.guilds.cache.get(id)?.name ?? null,
    { context: { id: guildId } }
);
```

| member | what it is |
| --- | --- |
| `broadcastEval(fn, options)` | runs `fn` on every cluster and returns one result per cluster. Without clusters it runs once, locally |
| `info` | this cluster's `id` and `shards`, the `count` of clusters on this machine, and the bot's `totalShards`, or `null` without clusters |
| `isPrimary` | true on the cluster with shard 0, and without clusters |
| `client` | the `ClusterClient` from discord-hybrid-sharding, or `null` without clusters |

## Options

### Plugin

```ts
seedcord.attach('sharding', HybridSharding, { loginTimeout: 60_000 });
```

| option | default | what it sets |
| --- | --- | --- |
| `loginTimeout` | 30 seconds, plus 7 for each shard | how many milliseconds a cluster's shards get to connect |

### Manager

`createClusterManager(file, options)` returns a discord-hybrid-sharding `ClusterManager` and takes the same options, except `mode`, which is always `process`. These are the ones you're most likely to set:

| option | default | what it sets |
| --- | --- | --- |
| `totalShards` | `'auto'` | how many shards the whole bot has. `'auto'` asks Discord |
| `shardsPerClusters` | split evenly | how many shards each cluster runs |
| `totalClusters` | one per CPU core | how many clusters to run, if you don't set `shardsPerClusters` |
| `token` | `DISCORD_BOT_TOKEN` | the bot token, which `'auto'` needs |
| `shutdownTimeout` | 30 seconds | how many milliseconds clusters get to stop before they're killed |
| `bridge` | none | the bridge to connect to, for a bot on several machines |

## Update without downtime

Build your bot, then send the manager SIGUSR2, or call `await manager.reload()` in it:

```sh
pnpm seedcord build
kill -USR2 <manager pid>
```

Each cluster gets a replacement that connects first and then takes over. If a replacement can't start, its old cluster keeps running and the reload stops. [Read what a reload needs and what it doesn't keep](https://dumbramkrishna.github.io/hybrid-sharding/updating).

## Several machines

Run a bridge on one machine:

```ts
// bridge.ts
import { createBridge } from 'seedcord-plugin-sharding/bridge';

await createBridge({
    host: '10.0.0.1',
    port: 4444,
    secret: process.env.BRIDGE_SECRET!,
    machines: 2,
    shardsPerClusters: 8
});
```

Then set `bridge: { host, port, secret }` in each machine's `cluster.ts`, in place of `totalShards` and `shardsPerClusters`. Keep the bridge on a private network, because its secret lets someone run code in your bot. [Read how to set it up](https://dumbramkrishna.github.io/hybrid-sharding/machines).

## What to watch for

- **Work that must run once.** Every cluster runs your whole bot, so a cron job runs once per cluster. Check `isPrimary` at the start of a task that should run once.
- **Shared data.** seedcord's default `core.kv` is in memory, so each cluster has its own records and cooldowns. Set a [driver](https://seedcord.org/guide/built-ins/drivers/) with shared storage. To keep counts exact, use one that implements `KvVersionedDriver`.
- **Small clusters.** Every cluster deploys your commands when it starts, and Discord limits global deploys to about two a minute. The manager waits 7 seconds per shard between clusters, so use at least 5 shards per cluster if you have more than a few.

## How it works

seedcord gives its login 10 seconds, but Discord normally lets one shard log in every 5 seconds, so a cluster of three can't make it. The plugin connects the shards in its `init()`, which can take longer, and holds back discord.js events until seedcord logs in.

When the manager gets SIGTERM or SIGINT, each cluster runs seedcord's normal shutdown and isn't restarted. If the manager crashes, its clusters shut themselves down.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
```

The tests run real clusters against a small Discord server of their own, so they don't need a bot token.

Commits follow [Conventional Commits](https://www.conventionalcommits.org), like `feat(plugin): ...`, `fix(manager): ...`, and `chore(deps): ...`.

To release a version, change `version` in `package.json`, commit it as `chore(release): v0.1.0`, and push a matching tag like `v0.1.0`. The [publish workflow](.github/workflows/publish.yml) tests it and publishes it to npm.

## License

[MIT](LICENSE). This is a community plugin and isn't affiliated with seedcord.
