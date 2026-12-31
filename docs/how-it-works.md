---
description: "See how the plugin gets past seedcord's login limit and stops every cluster cleanly."
---

# How it works

You don't need this page to use the plugin. It explains what happens when your clusters start and stop.

## The pieces

```txt
cluster.mjs (manager)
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

## Stopping once

seedcord shuts down cleanly on the first signal, and a second one kills it halfway. Pressing Ctrl+C normally signals every process in the terminal, and the manager would then signal its clusters again.

The manager avoids that by starting clusters in their own process group, except on Windows. Only the manager gets the Ctrl+C, and it sends each cluster exactly one SIGTERM.
