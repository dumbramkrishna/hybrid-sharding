---
description: "Split your bot's shards over several machines with the built-in bridge, and keep it online when one of them fails."
---

# Several machines

When one machine is too small for your bot, split its shards over more of them. A small program called the bridge tells each machine which shards to run, and passes messages between them.

You need the plugin's version 0.3.0 or later on every machine.

## Start the bridge

Put `bridge.ts` next to your `cluster.ts`:

::: code-group

```ts [bridge.ts]
import { createBridge } from 'seedcord-plugin-sharding/bridge';

await createBridge({
    host: '10.0.0.1', // this machine's private address
    port: 4444,
    secret: process.env.BRIDGE_SECRET!,
    machines: 2,
    shardsPerClusters: 8
});
```

:::

Add `BRIDGE_SECRET` to the `.env` on every machine. You can make one with `openssl rand -hex 32`. Then start the bridge on one machine. It needs little memory, so it can share one with your bot:

```sh
node --env-file=.env bridge.ts
```

::: warning
Anyone who has the secret and can reach the port can run code in your bot. Listen on a private network, and close the port to the internet. Traffic is encrypted, and you don't need a certificate.
:::

## Connect the machines

In `cluster.ts`, replace `totalShards` and `shardsPerClusters` with `bridge`. The same file works on every machine:

::: code-group

```ts [cluster.ts]
import { createClusterManager } from 'seedcord-plugin-sharding/manager';

const manager = createClusterManager('./dist/index.mjs', {
    bridge: {
        host: '10.0.0.1', // the bridge's private address
        port: 4444,
        secret: process.env.BRIDGE_SECRET!
    },
    execArgv: ['--enable-source-maps']
});

manager.on('clusterReady', (cluster) => {
    console.log(`Cluster ${cluster.id} is ready`);
});
await manager.spawn();
```

:::

Start it on each machine, in any order. The bridge waits 10 seconds after it starts, then logs who runs what:

```txt
server-a runs shards 0 to 15
server-b runs shards 16 to 31
```

Your bot's own code stays the same. [`broadcastEval()`](./broadcasting) now asks every cluster on every connected machine, and `isPrimary` is true on one cluster in the whole bot.

Machines take turns to log in, one cluster at a time, because Discord limits logins for the whole bot.

## Names

The bridge knows a machine by its hostname. One that restarts under the same name gets its shards back at once. Docker gives every container a new hostname, so set `name` there, and make it different on each machine:

```ts
bridge: {
    host: '10.0.0.1',
    port: 4444,
    secret: process.env.BRIDGE_SECRET!,
    name: 'server-a'
}
```

## Keep a spare

Connect more machines than `machines` says, and the extra ones wait. When a machine fails, a spare takes its shards. Try it:

<MachineMap />

| what happens | what the bridge does |
| --- | --- |
| a machine stops normally | gives its shards to a spare at once |
| a machine crashes and restarts | gives it the same shards back |
| a machine disappears | keeps its shards for a minute, then gives them to a spare |
| a machine returns after a spare took over | turns it away. Its manager stops with exit code 1, and waits as a spare if systemd or Docker restarts it |

Without a spare, those shards stay offline until a machine connects.

::: warning
If a machine loses only its connection to the bridge, its clusters keep running. Once a spare takes over after a minute, both answer the same commands until the first machine reaches the bridge again.
:::

## When the bridge is down

Your bot stays online, and the machines connect again once the bridge is back. Until then:

- `broadcastEval()` rejects, because the other machines can't answer.
- Clusters that crash start again without waiting for their turn.
- A manager you start has to wait for the bridge.

Run the bridge under systemd or Docker as well, so that it restarts by itself. The [unit for your bot](./production#systemd) works for it if you change `ExecStart` to `bridge.ts` and remove `ExecReload`.

## Update your bot

Copy the new build to every machine, then [reload](./updating) one machine after the other. If you reload them together, replacements wait for each other to log in and can run out of time.

## Change the number of shards or machines

The bridge keeps its plan while any machine runs. To change `totalShards`, `shardsPerClusters`, or `machines`, stop every manager, restart the bridge, and start the managers again. Your bot is offline in between.
