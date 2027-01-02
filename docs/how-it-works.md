---
description: "See how the plugin gets past seedcord's login limit and stops every cluster cleanly."
---

# How it works

You don't need this page to use the plugin. It explains what happens when your clusters start and stop.

## The pieces

```txt
cluster.ts (manager)
├─ cluster 0   dist/index.mjs   shards 0 to 7
├─ cluster 1   dist/index.mjs   shards 8 to 15
└─ cluster 2   dist/index.mjs   shards 16 to 23
```

A **shard** is one connection to Discord that carries some of your servers. A **cluster** is one process running your whole bot, with several shards. The **manager** starts the clusters and passes messages between them. [discord-hybrid-sharding](https://github.com/meister03/discord-hybrid-sharding) does that part, and this plugin fits it to seedcord.

## Getting past the login limit

seedcord gives its login 10 seconds. discord.js only counts as logged in once every shard has connected, and Discord normally lets one shard connect every 5 seconds. The third shard starts at about 10 seconds, so it's too late.

<LoginTimeline />

A seedcord plugin can set how long its own `init()` takes, and `init()` runs before login. So the plugin connects the shards there:

1. `init()` logs the discord.js client in and waits for every shard.
2. Until seedcord is ready for them, it holds back every event the client emits.
3. When seedcord calls `client.login()`, the plugin releases those events in order, and the login finishes at once.

Your handlers see one normal login and don't miss an event. It only uses seedcord's public API.

## Handing over

During a reload, the old cluster and its replacement are connected to the same shards, so Discord sends both of them every event. Only one may act on each:

1. The replacement connects and starts as usual, but the plugin keeps back the events from Discord.
2. Both stay connected for 2 more seconds, so an event that's still on its way to the old cluster gets there.
3. The manager tells the old cluster to let go. It stops passing events to your bot and answers with a list of those it handled.
4. The replacement handles the events it kept that aren't on the list, and then every new one.
5. The old cluster gets a SIGTERM and shuts down as it always does.

Commands and messages are matched by their id, and other events by their content. An old cluster that doesn't answer within 5 seconds is frozen, so the manager kills it.

If the old cluster crashes before the handover, nobody knows which events it finished. The replacement then only handles those from after the crash, so that nothing runs twice.

## Sharing shards between machines

The bridge splits the clusters into one equal part per machine. It gives each machine a part and a key that proves it, and every machine keeps a copy of the whole plan. If the bridge restarts, it has nothing saved, so it waits 10 seconds for machines that show their key before it gives out what's left.

Machines and the bridge check on each other every 5 seconds. After 15 seconds of silence, the connection counts as lost.

The connection is TLS with a key made from your secret, so a machine without it can't connect.

## Stopping once

seedcord shuts down cleanly on the first signal, and a second one kills it halfway. Pressing Ctrl+C normally signals every process in the terminal, and the manager would then signal its clusters again.

The manager avoids that by starting clusters in their own process group, except on Windows. Only the manager gets the Ctrl+C, and it sends each cluster exactly one SIGTERM.
