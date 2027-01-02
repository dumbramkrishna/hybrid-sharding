---
layout: page
sidebar: false
title: hybrid sharding
titleTemplate: Shards and clusters for seedcord bots
description: Run a seedcord Discord bot as clusters of shards, and grow past 2,500 servers without rewriting your handlers.
---

<HomeHero />

<div class="home vp-doc">

<div class="row"><div>

## Three shards <em>don't fit</em>

seedcord gives a bot 10 seconds to log in. Discord normally lets one shard in every 5, so the third one misses it. The plugin gives each cluster the time its shards need.

[See how it works](./how-it-works)

</div><LoginTimeline /></div>

<div class="band flip"><div class="row"><div>

## Two lines in your bot

Spread `shardOptions()` into your client options and attach the plugin. One small file, `cluster.ts`, starts the clusters. Your handlers stay as they are.

[Set it up](./getting-started)

</div><div>

::: code-group

```ts [src/bot.ts]
import {
    HybridSharding,
    shardOptions
} from 'seedcord-plugin-sharding';

const seedcord = new Seedcord({
    bot: {
        clientOptions: {
            intents: [GatewayIntentBits.Guilds],
            ...shardOptions()
        },
        interactions: { path: './handlers' }
    }
});

export default seedcord.attach('sharding', HybridSharding);
```

```ts [cluster.ts]
import {
    createClusterManager
} from 'seedcord-plugin-sharding/manager';

const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8
});
await manager.spawn();
```

:::

</div></div></div>

<div class="row"><div>

## Ask <em>every cluster</em>

Each cluster only knows its own servers. Run a typed function on all of them, and get one answer from each. Without clusters it runs once, so `seedcord dev` keeps working.

[Talk to every cluster](./broadcasting)

</div><div>

```ts
const counts = await this.core.sharding.broadcastEval(
    (client) => client.guilds.cache.size
);
// [2481, 2510, 2466], one per cluster
const servers = counts.reduce((sum, count) => sum + count, 0);
```

</div></div>

<div class="band night flip"><div class="row"><div>

## Update while <em>it's online</em>

Clusters are replaced one at a time, and each old one keeps answering until the new one takes over. If the new version can't start, the old one stays.

[Update without downtime](./updating)

</div><HandoverTimeline /></div></div>

<div class="row"><div>

## Outgrow <em>one machine</em>

A small bridge splits your shards over several machines and lets them take turns to log in. Connect one more as a spare, and it takes over when another fails.

[Use several machines](./machines)

</div><MachineMap /></div>

</div>
