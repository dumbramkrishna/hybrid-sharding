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

The package is on GitHub Packages, which asks for a token even for public packages. Create a [classic personal access token](https://github.com/settings/tokens) with the `read:packages` scope, then add it to the `.npmrc` in your home folder:

::: code-group

```ini [~/.npmrc]
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

:::

::: warning
Keep the token out of your project's `.npmrc`, because that file usually gets committed.
:::

Next to your bot's `package.json`, say where the package comes from:

::: code-group

```ini [.npmrc]
@dumbramkrishna:registry=https://npm.pkg.github.com
```

:::

```sh
pnpm add @dumbramkrishna/hybrid-sharding
```

## Attach the plugin

Spread `shardOptions()` into your client options and attach `HybridSharding`:

::: code-group

```ts [src/bot.ts]
import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';
import { clusterInfo, HybridSharding, shardOptions } from '@dumbramkrishna/hybrid-sharding';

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
    server: { port: 3000 + (clusterInfo()?.id ?? 0) }
});

export default seedcord.attach('sharding', HybridSharding);
```

:::

`shardOptions()` tells discord.js which shards belong to this cluster. Without clusters it's empty, so the same file works in development.

## Write a manager

The manager starts your built bot several times. Put it next to `package.json`, outside `src`:

::: code-group

```js [cluster.mjs]
import { createClusterManager } from '@dumbramkrishna/hybrid-sharding/manager';

const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8,
    execArgv: ['--enable-source-maps']
});

manager.on('clusterReady', (cluster) => console.log(`Cluster ${cluster.id} is ready`));
await manager.spawn();
```

:::

## Run it

```sh
pnpm seedcord codegen
pnpm seedcord build
node --env-file=.env cluster.mjs
```

Codegen types `this.core.sharding` in your handlers. The manager reads `DISCORD_BOT_TOKEN` from your `.env`.

While you develop, keep using `seedcord dev`. It runs your bot as one process without clusters.

Next, [ask every cluster something](./broadcasting) from a handler.
