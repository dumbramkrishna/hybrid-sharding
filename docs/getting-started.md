---
description: "Set up hybrid sharding in a seedcord bot with two lines in bot.ts and one manager file."
---

# Getting started

Turn a seedcord bot into one that runs as several clusters. It takes two lines in `bot.ts` and one new file.

## Do you need this?

Discord requires sharding once a bot is in 2,500 servers. Well below that, one process is simpler and you can skip this plugin.

You need:

- a bot on `@seedcord/gateway` 1.0 or later, with discord.js 14
- Node 24.22.1 or later, or 26.12.1 or later

Bots on `@seedcord/http` don't hold a connection to Discord, so they don't have shards.

## Install

::: code-group

```sh [pnpm]
pnpm add seedcord-plugin-sharding
```

```sh [npm]
npm install seedcord-plugin-sharding
```

```sh [yarn]
yarn add seedcord-plugin-sharding
```

:::

::: details Coming from 0.1?
The package moved from GitHub Packages to npm and has a new name.

1. Remove `@dumbramkrishna/hybrid-sharding`, and its lines in your `.npmrc` files.
2. Install `seedcord-plugin-sharding` and change the name in your imports.
3. Set your port with `clusterPort(3000)` in place of `3000 + id`. Reloads need it.
:::

## Attach the plugin

Spread `shardOptions()` into your client options and attach `HybridSharding`:

::: code-group

```ts [src/bot.ts]
import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';
import {
    clusterPort,
    HybridSharding,
    shardOptions
} from 'seedcord-plugin-sharding';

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

:::

`shardOptions()` tells discord.js which shards belong to this cluster. Without clusters it's empty, so the same file works in development.

`clusterPort(3000)` gives cluster 0 port 3000, cluster 1 port 3001, and so on. Leave `server` out if your bot doesn't need it.

## Write a manager

The manager starts your built bot several times. Put it next to `package.json`, outside `src`. Node runs TypeScript directly, so this file needs no build step:

::: code-group

```ts [cluster.ts]
import { createClusterManager } from 'seedcord-plugin-sharding/manager';

const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8,
    execArgv: ['--enable-source-maps']
});

manager.on('clusterReady', (cluster) => {
    console.log(`Cluster ${cluster.id} is ready`);
});
await manager.spawn();
```

:::

## Run it

```sh
pnpm seedcord codegen
pnpm seedcord build
node --env-file=.env cluster.ts
```

Codegen types `this.core.sharding` in your handlers. Node loads `DISCORD_BOT_TOKEN` from your `.env`, and the manager passes it on.

You should see a line for each cluster:

```txt
Cluster 0 is ready
Cluster 1 is ready
```

Clusters start one after another, 7 seconds per shard apart, so with 8 shards each the second one starts after about a minute. If one doesn't show up, look for its message in [Troubleshooting](./troubleshooting).

While you develop, keep using `seedcord dev`. It runs your bot as one process without clusters.

## Next steps

- [Ask every cluster something](./broadcasting) from a handler
- [Choose how many shards](./sizing) each cluster gets
- [Get ready for production](./production), with systemd or Docker
- [Update without downtime](./updating)
- [Use several machines](./machines)
