<script setup lang="ts">
import { computed, ref } from 'vue';

const servers = ref(20_000);
const perCluster = ref(8);

const whole = (value: number | string, max: number) => Math.min(max, Math.max(1, Math.floor(Number(value)) || 1));
// Discord recommends about one shard per 1,000 servers.
const shards = computed(() => Math.ceil(whole(servers.value, 10_000_000) / 1000));
const clusters = computed(() => Math.ceil(shards.value / whole(perCluster.value, 1000)));
// The manager waits 7 seconds for each shard of a cluster before it starts the next one.
const seconds = computed(() => (clusters.value - 1) * whole(perCluster.value, 1000) * 7);
const wait = computed(() => {
    if (seconds.value < 90) return `${seconds.value} seconds`;
    if (seconds.value < 5400) return `${Math.round(seconds.value / 60)} minutes`;
    return `${(seconds.value / 3600).toFixed(1)} hours`;
});
</script>

<template>
    <div class="calculator">
        <div class="inputs">
            <label>Servers <input v-model="servers" type="number" min="1" step="1000" /></label>
            <label>Shards per cluster <input v-model="perCluster" type="number" min="1" /></label>
        </div>
        <dl aria-live="polite">
            <div><dt>Shards</dt><dd>{{ shards.toLocaleString('en') }}</dd></div>
            <div><dt>Clusters</dt><dd>{{ clusters.toLocaleString('en') }}</dd></div>
            <div><dt>Until the last cluster starts</dt><dd>{{ clusters === 1 ? 'right away' : wait }}</dd></div>
        </dl>
    </div>
</template>

<style scoped>
.calculator { margin: 24px 0 32px; border: 2px solid var(--ink); background: var(--vp-c-bg-elv); box-shadow: 6px 6px 0 var(--hard-shadow); }
.inputs { display: flex; flex-wrap: wrap; gap: 20px; padding: 20px; border-bottom: 2px solid var(--ink); }
label { flex: 1 1 180px; font-weight: 600; font-size: 14px; }
input { display: block; width: 100%; margin-top: 6px; padding: 8px 10px; border: 1px solid var(--ink); background: var(--vp-c-bg); font-size: 16px; font-variant-numeric: tabular-nums; }
input:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; }
dl { display: flex; flex-wrap: wrap; gap: 20px; margin: 0; padding: 20px; }
dl div { flex: 1 1 130px; }
dt { font-size: 14px; color: var(--vp-c-text-2); }
dd { margin: 4px 0 0; font-family: var(--font-display); font-size: 24px; line-height: 1.2; font-weight: 600; }
</style>
