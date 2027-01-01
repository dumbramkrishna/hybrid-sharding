---
description: "Update without downtime, and handle cron jobs, shared data, ports, and crashes once your bot runs as clusters."
---

# Running in production

Every cluster runs your whole bot. Most code doesn't care, but a few things change once there's more than one.

## Work that must run once

A cron job in your bot runs once per cluster. To run it once for the whole bot, stop early on the others:

```ts
if (!this.core.sharding.isPrimary) return;
```

`isPrimary` is true on the cluster that has shard 0, and always true without clusters. If that cluster is restarting when the job is due, the job doesn't run.

## Shared data

seedcord keeps `core.kv` in memory unless you set a [driver](https://seedcord.org/guide/built-ins/drivers/), so each cluster has its own records and its own cooldowns. Someone could use a command again from a server on another cluster.

Set a driver with shared storage, like Redis. To keep counts exact when two clusters write at once, it has to implement `KvVersionedDriver`.

## Ports

Clusters on one machine can't share a port. With `clusterPort(3000)` from the [setup](./getting-started#attach-the-plugin), cluster 0 answers its health check on 3000, cluster 1 on 3001, and so on.

During a reload, a cluster and its replacement run side by side, so the replacement needs a port of its own. With 4 clusters, cluster 0 moves from 3000 to 3004, and the next reload moves it back. Keep twice as many ports free as you have clusters, and let your health checks try both.

::: warning
If you set the port yourself, like `3000 + id`, every reload fails because the port is still taken. Use `clusterPort()`.
:::

## Updating without downtime

Build the new version, then tell the manager to reload:

```sh
pnpm seedcord build
kill -USR2 <manager pid>
```

Windows doesn't have that signal. There, or to start a reload from your own code, call `await manager.reload()` in the manager.

Clusters are replaced one at a time. Each replacement connects and starts while the old cluster keeps answering, then takes over, and the old one finishes its work and stops. Commands and messages are handled once, by one of the two.

If a replacement can't start, the reload stops there. Its old cluster and the ones after it keep running the old version, and the clusters before it already run the new one. Fix the problem and reload again.

Before you rely on it:

- **Memory.** You need room for one more cluster while a reload runs.
- **Logins.** A reload logs in every shard again, and Discord normally allows 1,000 logins a day. The manager checks first and won't start a reload that needs more than you have left.
- **What's in memory is lost**, as in any restart. That includes cooldowns without a shared driver, open collectors, and voice connections.
- **Both versions run for a while**, so a database change has to work with the old one too.
- **Timers.** A cron job can run in both clusters while they overlap. `isPrimary` is only true in one of them.
- **The manager itself isn't replaced.** Changing `cluster.mjs`, the number of shards, or the plugin's version needs a full restart.

## Stopping

Send SIGTERM or SIGINT to the manager only. It tells each cluster to stop once, waits for seedcord's normal shutdown, and exits. If the manager crashes, its clusters notice and shut themselves down.

::: tip Docker
`docker stop` kills a container after 10 seconds, but a cluster may need up to 28. Give it longer with `docker stop -t 35`, or lower [`lifecycle.shutdownDeadline`](https://seedcord.org/guide/plugins/lifecycle/#the-shutdown-deadline) in your bot's config.
:::

## Crashes

If a cluster crashes, the manager starts it again, up to 3 times an hour. Change that with [`restarts`](./options#manager), and run the manager under something that restarts it too, like systemd or Docker.
