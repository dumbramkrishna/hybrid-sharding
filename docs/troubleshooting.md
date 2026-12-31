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

Two clusters are listening on the same port. Give each its own, as in [the setup](./getting-started#attach-the-plugin).

## 401 Unauthorized when installing

GitHub Packages didn't accept your token. Check that it's a **classic** token with `read:packages`, that it hasn't expired, and that it's in the `.npmrc` in your home folder.

## A variable is not defined in broadcastEval

The function uses something from outside itself. Pass it through [`context`](./broadcasting#pass-values-in) instead.
