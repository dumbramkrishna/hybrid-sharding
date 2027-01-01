---
description: "Fix the errors you might see while setting up or running clusters."
---

# Troubleshooting

Find the message you're seeing.

## clientOptions doesn't hold this cluster's shards

`bot.ts` is missing `...shardOptions()`. Add it inside `clientOptions`, and don't set `shards` or `shardCount` yourself. The plugin stops here on purpose, because otherwise every cluster would connect every shard and answer each command again.

## This cluster's shards didn't connect within …ms

The shards needed longer than `loginTimeout`. If several clusters start at the same time, they wait for each other, so check that you didn't lower the manager's `spawnOptions.delay`. Otherwise raise [`loginTimeout`](./options#plugin).

## Task "bot-initialization" timed out after 10000ms

This is seedcord's own login limit, so the plugin isn't attached in the bot that's running. Check the `attach` call in `bot.ts`, then build again, because the manager runs `dist`.

## A Token must be provided, when totalShards is set on auto

The manager can't see `DISCORD_BOT_TOKEN`. It doesn't read `.env` by itself, so start it with `node --env-file=.env cluster.mjs`.

## The port is already in use

Two clusters are listening on the same port. Set it with `clusterPort()`, as in [the setup](./getting-started#attach-the-plugin). It also gives a cluster's replacement a free port during a reload.

## Cluster … wasn't replaced, and the old one keeps running

The new version couldn't start, so the reload stopped. The rest of the message says why, and the new cluster's own log has the details. Often it's the port, as above, or an error in the new code. Your bot is still online, so fix it, build, and [reload](./updating) again.

## Some clusters are still starting

A reload needs every cluster to be ready. Wait until the manager has logged all of them. If one never gets ready, its own log says why.

## A reload needs … logins, and Discord allows … more today

Discord limits how often a bot can log in, normally to 1,000 times a day, and resets the token of a bot that goes over. Wait until tomorrow, and check whether a cluster keeps crashing, because every restart uses logins too.

## This cluster was told to stop while it was starting

You stopped the manager, or it crashed, before this cluster had finished logging in. If you stopped it, you can ignore this. Otherwise look for the manager's own error.

## A variable is not defined in broadcastEval

The function uses something from outside itself. Pass it through [`context`](./broadcasting#pass-values-in) instead.
