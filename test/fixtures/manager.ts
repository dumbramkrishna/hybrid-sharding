import { fileURLToPath } from 'node:url';

import { createClusterManager } from 'seedcord-plugin-sharding/manager';

import type { BridgeConnection, ReloadOptions } from 'seedcord-plugin-sharding/manager';

const say = (event: string, data: object = {}): void => console.log(`@@${JSON.stringify({ event, ...data })}`);

const manager = createClusterManager(fileURLToPath(new URL('bot.ts', import.meta.url)), {
    ...(process.env.BRIDGE
        ? { bridge: JSON.parse(process.env.BRIDGE) as BridgeConnection }
        : { totalShards: Number(process.env.SHARDS), shardsPerClusters: Number(process.env.PER_CLUSTER) }),
    respawn: process.env.RESPAWN !== 'off'
});
manager.on('clusterReady', (cluster) => say('clusterReady', { id: cluster.id }));
// The tests ask for a reload this way, to choose its options and see how it ends.
process.on('message', (options: ReloadOptions | 'broadcast') => {
    if (options === 'broadcast') {
        [...manager.clusters.values()][0]!.send('broadcast' as never);
        return;
    }
    manager.reload(options).then(
        () => say('reloaded'),
        (error: Error) => say('reloadFailed', { message: error.message })
    );
});
await manager.spawn();
