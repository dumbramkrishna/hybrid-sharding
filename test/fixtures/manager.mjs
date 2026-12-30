import { fileURLToPath } from 'node:url';

import { createClusterManager } from '@dumbramkrishna/hybrid-sharding/manager';

const manager = createClusterManager(fileURLToPath(new URL('bot.mjs', import.meta.url)), {
    totalShards: Number(process.env.SHARDS),
    shardsPerClusters: Number(process.env.PER_CLUSTER),
    respawn: process.env.RESPAWN !== 'off'
});
manager.on('clusterReady', (cluster) => console.log(`@@${JSON.stringify({ event: 'clusterReady', id: cluster.id })}`));
await manager.spawn();
