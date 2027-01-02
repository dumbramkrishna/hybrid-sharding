---
description: "Handle cron jobs, shared data, ports, systemd, Docker, several machines, and crashes once your bot runs as clusters."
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

During a [reload](./updating), a cluster and its replacement run side by side, so the replacement needs a port of its own. With 4 clusters, cluster 0 moves from 3000 to 3004, and the next reload moves it back. Keep twice as many ports free as you have clusters, and let your health checks try both.

## Updating without downtime

Build your bot and send the manager SIGUSR2. It replaces the clusters one at a time while the others keep working. [See how to reload](./updating).

## Stopping

Send SIGTERM or SIGINT to the manager only. It tells each cluster to stop once, waits for seedcord's normal shutdown, and exits. If the manager crashes, its clusters notice and shut themselves down.

A cluster that gets a second signal stops at once, without finishing its work. Make sure nothing else signals the clusters, as below.

## systemd

::: code-group

```ini [/etc/systemd/system/my-bot.service]
[Unit]
Description=My Discord bot
After=network-online.target
Wants=network-online.target

[Service]
User=bot
WorkingDirectory=/srv/my-bot
ExecStart=/usr/bin/node --env-file=.env cluster.ts
ExecReload=/bin/kill -USR2 $MAINPID
KillMode=mixed
Restart=always

[Install]
WantedBy=multi-user.target
```

:::

`KillMode=mixed` matters. By default, systemd signals the clusters as well as the manager, so a cluster can get two signals and lose the commands it's working on.

With `ExecReload`, `systemctl reload my-bot` starts a [rolling reload](./updating). It returns right away, so follow the reload with `journalctl -fu my-bot`.

## Docker

Start the manager directly, so that it gets the signal and not a shell or a package manager:

```dockerfile
CMD ["node", "cluster.ts"]
```

`docker stop` kills a container after 10 seconds, but a cluster may need up to 28. Give it longer with `docker stop -t 35`, or lower [`lifecycle.shutdownDeadline`](https://seedcord.org/guide/plugins/lifecycle/#the-shutdown-deadline) in your bot's config.

A new image needs a new container, so a rolling reload can't bring one in.

## Several machines

Once one machine is too small, you can [split your shards over more of them](./machines).

## Crashes

If a cluster crashes, the manager starts it again, up to 3 times an hour. Change that with [`restarts`](./options#manager), and run the manager under something that restarts it too, like systemd or Docker.
