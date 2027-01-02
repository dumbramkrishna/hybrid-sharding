---
description: "Reload your clusters one at a time to put a new version of your bot online without going offline."
---

# Updating without downtime

A rolling reload replaces your clusters one at a time. Each old cluster keeps answering until its replacement takes over, so your bot stays online.

<HandoverTimeline />

## Before your first reload

Set your bot's port with [`clusterPort()`](./getting-started#attach-the-plugin). A cluster and its replacement run side by side for a moment, so they can't share one.

::: warning
With a port like `3000 + id`, every reload fails because the old cluster is still using it. If your bot doesn't open a port, you have nothing to change.
:::

## Reload

Build the new version, then send SIGUSR2 to the manager:

```sh
pnpm seedcord build
kill -USR2 <manager pid>
```

If you use systemd, [`systemctl reload`](./production#systemd) does that for you. If you start the manager by hand, log `process.pid` in `cluster.ts` to get its id.

`clusterReady` fires again for each replacement, so the manager from the setup logs `Cluster 0 is ready`, then `Cluster 1 is ready`, and so on.

### From your own code

Windows doesn't have SIGUSR2. There, or to start a reload yourself, call `reload()` in the manager:

```ts
try {
    await manager.reload();
    console.log('Every cluster runs the new version');
} catch (error) {
    console.error('The reload stopped:', error);
}
```

It takes [two options](./options#manager-reload-options).

## When something goes wrong

| what happens | what the manager does |
| --- | --- |
| a replacement can't start | stops the reload. The old cluster keeps running |
| a replacement crashes during the handover | the same |
| an old cluster crashes | restarts it, and goes on with the reload |
| an old cluster is frozen | kills it, and the replacement takes over |
| a replacement crashes after it took over | restarts it, like any cluster |

When a reload stops halfway, the clusters before that point already run the new version, and the others still run the old one. Fix the problem, build, and reload again.

## What to plan for

- **Several machines.** Each manager reloads its own clusters, so [go one machine at a time](./machines#update-your-bot).
- **Memory.** You need room for one more cluster while a reload runs.
- **Logins.** Every shard logs in again, and Discord normally allows 1,000 logins a day. The manager checks first, and won't start a reload that needs more than you have left.
- **Two versions at once.** Both run until the reload is done, so a database change has to work with the old version too.
- **What's in memory is lost**, as in any restart. That includes open collectors, voice connections, and cooldowns without a [shared driver](./production#shared-data).
- **Timers.** A cron job can run in both clusters while they overlap. [`isPrimary`](./production#work-that-must-run-once) is only true in one of them.

## When you need a full restart

A reload only replaces the clusters. Restart the manager after you change:

- `cluster.ts` or its options, including the number of shards
- the version of this plugin
- your `.env`, because clusters get their environment from the manager
- your Docker image, because a running container keeps its old files
