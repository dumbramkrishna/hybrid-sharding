---
description: "Work out how many shards and clusters your bot needs, with a small calculator."
---

# Choosing a size

Decide how many shards each cluster runs. For most bots, 8 is a fine place to start.

<SizeCalculator />

This assumes one shard per 1,000 servers, which is about what Discord recommends. With `totalShards: 'auto'`, the manager asks Discord for the real number.

## What to weigh up

**More shards per cluster** means fewer processes, so less memory. Each process loads your whole bot, its dependencies, and its own caches.

**Fewer shards per cluster** spreads the work over more CPU cores, and a crash takes fewer servers offline.

There's no point in running many more clusters than you have CPU cores.

## Use at least 5 per cluster

Every cluster deploys your commands when it starts, and Discord limits global deploys to about two a minute. The manager waits 7 seconds per shard before it starts the next cluster, so 5 or more shards keep you under that limit. If you only have two or three clusters, fewer is fine.

## Set it

::: code-group

```ts [cluster.ts]
const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8
});
```

:::

If you set `totalClusters` instead, the shards are split evenly between that many clusters.

## Use less memory

discord.js keeps the last 200 messages of every channel. If your bot doesn't read old messages, keep fewer:

::: code-group

```ts [src/bot.ts]
import { GatewayIntentBits, Options } from 'discord.js';

clientOptions: {
    intents: [GatewayIntentBits.Guilds],
    makeCache: Options.cacheWithLimits({
        ...Options.DefaultMakeCacheSettings,
        MessageManager: 1
    }),
    ...shardOptions()
}
```

:::

In our test with 80,000 messages, that took one process from 256 MB to 95 MB. Commands used about 30% more CPU.

discord.js only tells you about edits and deletes of messages it still has, unless you turn on [partials](https://discordjs.guide/legacy/popular-topics/partials). Bots without the `GuildMessages` or `DirectMessages` intent don't get messages, so this changes nothing for them.
