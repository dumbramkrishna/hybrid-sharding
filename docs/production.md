---
description: "Handle cron jobs, shared data, ports, shutdowns, and crashes once your bot runs as clusters."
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

Clusters on one machine can't share a port. The [setup](./getting-started#attach-the-plugin) adds the cluster's id, so cluster 0 answers its health check on 3000, cluster 1 on 3001, and so on.

## Stopping

Send SIGTERM or SIGINT to the manager only. It tells each cluster to stop once, waits for seedcord's normal shutdown, and exits. If the manager crashes, its clusters notice and shut themselves down.

::: tip Docker
`docker stop` kills a container after 10 seconds, but a cluster may need up to 28. Give it longer with `docker stop -t 35`, or lower [`lifecycle.shutdownDeadline`](https://seedcord.org/guide/plugins/lifecycle/#the-shutdown-deadline) in your bot's config.
:::

## Crashes

If a cluster crashes, the manager starts it again, up to 3 times an hour. Change that with [`restarts`](./options#manager), and run the manager under something that restarts it too, like systemd or Docker.
