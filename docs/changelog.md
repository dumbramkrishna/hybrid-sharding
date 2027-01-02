---
description: "What changed in each version of the plugin, and what to do when you update."
---

# Changelog

To get the latest version, run `pnpm update seedcord-plugin-sharding --latest` and restart the manager. A reload isn't enough for a new version of the plugin.

## 0.3.0

*January 2, 2027*

**Added**

- [Several machines](./machines). A small bridge splits your shards over them, and a spare can take over when one fails.
- `broadcastEval()` asks every cluster on every machine, and machines take turns to log in.

If your bot runs on one machine, you have nothing to change.

## 0.2.2

*January 1, 2027*

Makes reloads and shutdowns safe when something crashes in the middle of them.

**Fixed**

- If a replacement died during the handover, its shards could stay offline while the reload reported success. Now the old cluster keeps running, and the reload reports the failure.
- If the old cluster crashed during a reload, some commands were answered twice.
- Stopping the manager during a reload took 25 seconds and cut the replacement off. It now stops cleanly in a few seconds.
- If the manager crashed while a cluster was logging in, that cluster still connected all of its shards. It now stops right away.

## 0.2.1

*January 1, 2027*

**Fixed**

- During a reload, an old cluster could get two stop signals and lose the commands it was working on.

::: warning
If you use reloads on 0.2.0, update.
:::

## 0.2.0

*January 1, 2027*

**Added**

- [Rolling reloads](./updating). Send the manager SIGUSR2 or call `manager.reload()` to put a new version online without downtime.
- [`clusterPort()`](./options#helpers), which gives every cluster a free port, even during a reload.

**Changed**

- The package is now `seedcord-plugin-sharding` on npm. You don't need a GitHub token to install it anymore.

**To update from 0.1**, follow [these three steps](./getting-started#install).

## 0.1.1

*December 31, 2026*

**Changed**

- Works with the stable seedcord 1.0.

## 0.1.0

*December 30, 2026*

The first version: clusters with any number of shards, `broadcastEval()`, `isPrimary`, and clean shutdowns.
