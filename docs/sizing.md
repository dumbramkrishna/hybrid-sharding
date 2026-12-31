---
description: "Work out how many shards and clusters your bot needs, with a small calculator."
---

# Choosing a size

Decide how many shards each cluster runs. For most bots, 8 is a fine place to start.

<ShardCalculator />

This assumes one shard per 1,000 servers, which is about what Discord recommends. With `totalShards: 'auto'`, the manager asks Discord for the real number.

## What to weigh up

**More shards per cluster** means fewer processes, so less memory. Each process loads your whole bot, its dependencies, and its own caches.

**Fewer shards per cluster** spreads the work over more CPU cores, and a crash takes fewer servers offline.

There's no point in running many more clusters than you have CPU cores.

## Use at least 5 per cluster

Every cluster deploys your commands when it starts, and Discord limits global deploys to about two a minute. The manager waits 7 seconds per shard before it starts the next cluster, so 5 or more shards keep you under that limit. If you only have two or three clusters, fewer is fine.

## Set it

::: code-group

```js [cluster.mjs]
const manager = createClusterManager('./dist/index.mjs', {
    totalShards: 'auto',
    shardsPerClusters: 8
});
```

:::

If you set `totalClusters` instead, the shards are split evenly between that many clusters.
