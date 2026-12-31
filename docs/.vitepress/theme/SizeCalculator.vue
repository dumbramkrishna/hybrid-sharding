<script setup lang="ts">
import { computed, ref } from 'vue';

const servers = ref<number | string>(20_000);
const perCluster = ref<number | string>(8);
const whole = (value: number | string, max: number) => Math.min(max, Math.max(1, Math.floor(Number(value)) || 1));

// Discord recommends about one shard per 1,000 servers.
const shards = computed(() => Math.ceil(whole(servers.value, 10_000_000) / 1000));
const size = computed(() => whole(perCluster.value, 1000));
const clusters = computed(() => Math.ceil(shards.value / size.value));
const count = (value: number, noun: string) => `${value.toLocaleString('en')} ${noun}${value === 1 ? '' : 's'}`;

// The manager waits 7 seconds for each shard of a cluster before it starts the next one.
const wait = computed(() => {
    const seconds = (clusters.value - 1) * size.value * 7;
    if (seconds === 0) return 'right away';
    if (seconds < 90) return `after ${seconds} seconds`;
    if (seconds < 5400) return `after ${Math.round(seconds / 60)} minutes`;
    return `after ${(seconds / 3600).toFixed(1)} hours`;
});
</script>

<template>
    <div class="calculator">
        <div class="inputs">
            <label>Servers<input v-model="servers" type="number" min="1" step="1000" /></label>
            <label>Shards per cluster<input v-model="perCluster" type="number" min="1" /></label>
        </div>
        <div aria-live="polite">
            <p class="answer">{{ count(shards, 'shard') }} in {{ count(clusters, 'cluster') }}</p>
            <p>The last cluster starts {{ wait }}.</p>
        </div>
    </div>
</template>

<style scoped>
.calculator { margin: 28px 0 36px; padding: 28px; border-radius: 28px; background: var(--vp-c-bg-soft); }
.inputs { display: flex; flex-wrap: wrap; gap: 16px 20px; margin-bottom: 24px; }
label { flex: 1 1 180px; font-weight: 600; }
input { display: block; width: 100%; margin-top: 6px; padding: 10px 16px; border-radius: 999px; background: var(--vp-c-bg); font-size: 17px; font-variant-numeric: tabular-nums; }
input:focus-visible { outline: 3px solid var(--vp-c-brand-1); outline-offset: 2px; }
.calculator p { margin: 0; }
.calculator .answer { margin-bottom: 4px; font-family: var(--font-display); font-size: 32px; line-height: 1.2; }
</style>
