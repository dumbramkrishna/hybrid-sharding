---
description: "Every option of the HybridSharding plugin and the cluster manager, with its default."
---

# Options

## Plugin

```ts
seedcord.attach('sharding', HybridSharding, { loginTimeout: 60_000 });
```

| option | default | what it sets |
| --- | --- | --- |
| `loginTimeout` | 30 seconds, plus 7 for each shard | how many milliseconds a cluster's shards get to connect |

## Manager

`createClusterManager(file, options)` returns the `ClusterManager` from [discord-hybrid-sharding](https://github.com/meister03/discord-hybrid-sharding), so its events and methods work too. It takes the same options, except `mode`, which is always `process`. These are the ones you're most likely to set:

| option | default | what it sets |
| --- | --- | --- |
| `totalShards` | `'auto'` | how many shards the whole bot has. `'auto'` asks Discord |
| `shardsPerClusters` | split evenly | how many shards each cluster runs |
| `totalClusters` | one per CPU core | how many clusters to run, if you don't set `shardsPerClusters` |
| `token` | `DISCORD_BOT_TOKEN` | the bot token, which `'auto'` needs |
| `execArgv` | none | flags for each cluster's Node process |
| `restarts` | `{ max: 3, interval: 3_600_000 }` | how often a crashed cluster is restarted, per interval in milliseconds |
| `shutdownTimeout` | 30 seconds | how many milliseconds clusters get to stop before they're killed |
| `bridge` | none | the [bridge](#bridge) that decides what this machine runs |

Keep `shutdownTimeout` at least 3 seconds above your bot's `lifecycle.shutdownDeadline`, because seedcord flushes its logs after that deadline.

### `manager.reload(options)` {#manager-reload-options}

Replaces every cluster with one that runs the code on disk, [without downtime](./updating). It resolves once all of them are replaced, and rejects if a replacement can't start.

| option | default | what it sets |
| --- | --- | --- |
| `timeout` | 60 seconds, plus 7 for each of the cluster's shards | how many milliseconds a replacement gets to connect and start |
| `delay` | 7 seconds | how many milliseconds to leave between one replacement connecting and the next one starting |

## Bridge

These are for a bot on [several machines](./machines).

### `createBridge(options)` {#create-bridge}

Starts the bridge. It comes from `seedcord-plugin-sharding/bridge`, and resolves to an object with its `port` and a `close()` method.

| option | default | what it sets |
| --- | --- | --- |
| `port` | required | the port to listen on |
| `host` | every address | the address to listen on. Use a private one |
| `secret` | required | at least 16 characters, the same on every machine |
| `machines` | required | how many machines share the shards |
| `shardsPerClusters` | required | how many shards each cluster runs |
| `totalShards` | `'auto'` | how many shards the whole bot has. `'auto'` asks Discord |
| `token` | `DISCORD_BOT_TOKEN` | the bot token, which `'auto'` needs |

### The manager's `bridge` option {#manager-bridge}

Connects a manager to the bridge. Leave out `totalShards`, `totalClusters`, `shardsPerClusters`, `shardList`, and `clusterList`, because the bridge decides them.

| option | default | what it sets |
| --- | --- | --- |
| `host` | required | the bridge's address |
| `port` | required | the bridge's port |
| `secret` | required | the bridge's secret |
| `name` | the hostname | what the bridge calls this machine. Each one needs its own |

## Helpers

| function | what it returns |
| --- | --- |
| `shardOptions()` | the `shards` and `shardCount` for `clientOptions`, or an empty object without clusters |
| `clusterPort(base)` | a port that no other cluster on this machine uses, or `base` without clusters |
| `clusterInfo()` | this cluster's `id` and `shards`, the `count` of clusters on this machine, and the bot's `totalShards`, or `null` without clusters |

They all work before your bot starts, so you can use them in its config.
