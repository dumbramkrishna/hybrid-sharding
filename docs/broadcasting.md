---
description: "Run a typed function on every cluster of your bot and get one result back from each."
---

# Talking to every cluster

Each cluster only knows its own servers. To get an answer for the whole bot, ask all of them with `broadcastEval()`.

## Count every server

`this.core.sharding` is the plugin, under the key you attached it with. `broadcastEval()` runs your function on every cluster, also on [other machines](./machines), and returns one result from each:

::: code-group

```ts [src/handlers/Stats.ts]
import { SlashHandler, SlashRoute } from '@seedcord/gateway';

@SlashRoute('stats')
export class Stats extends SlashHandler<'stats'> {
    public async execute(): Promise<void> {
        await this.defer();
        const counts = await this.core.sharding.broadcastEval(
            (client) => client.guilds.cache.size
        );
        const servers = counts.reduce((sum, count) => sum + count, 0);
        await this.edit(`I'm in ${servers} servers.`);
    }
}
```

:::

The handler defers first because a busy cluster can take longer than the three seconds Discord allows for a reply.

## Pass values in

Your function is sent to the other clusters as source text. It can't use imports or variables from outside itself, so pass what it needs through `context`:

```ts
const found = await this.core.sharding.broadcastEval(
    (client, { id }) => client.guilds.cache.get(id)?.name ?? null,
    { context: { id: guildId } }
);
const name = found.find((result) => result !== null);
```

`context` and the results cross between processes as JSON. A `Date` arrives as a string, and a `Map` arrives as an empty object. The result types already account for that.

::: warning
The function runs with full access to your bot. Never build it from text that a user sent.
:::

## Without clusters

Under `seedcord dev`, the function runs once in the same process and you get an array with one result. You don't need a separate code path for development.

One thing to watch for: a function that wrongly uses an outside variable still works there, and only fails once you run real clusters.

## Everything on the plugin

| member | what it is |
| --- | --- |
| `broadcastEval(fn, options)` | runs `fn` on every cluster. `options` takes `context` and a `timeout` in milliseconds |
| `info` | this cluster's `id` and `shards`, the `count` of clusters on this machine, and the bot's `totalShards`, or `null` without clusters |
| `isPrimary` | true on the cluster with shard 0, and without clusters |
| `client` | the discord-hybrid-sharding [`ClusterClient`](https://github.com/meister03/discord-hybrid-sharding), or `null` without clusters |
