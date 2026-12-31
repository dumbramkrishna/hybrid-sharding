<script setup lang="ts">
// Discord normally lets one shard log in every 5 seconds. The axis runs for 15.
const left = (seconds: number) => `${(seconds / 15) * 100}%`;
const lanes = [
    { name: 'seedcord alone', limit: 10, end: 'Shard 2 starts too late, so the bot stops.' },
    { name: 'With this plugin', limit: null, end: 'Every shard gets its turn, so the bot starts.' }
];
</script>

<template>
    <figure class="timeline">
        <div v-for="lane in lanes" :key="lane.name" class="lane">
            <p class="name">{{ lane.name }}</p>
            <div class="track" aria-hidden="true">
                <span class="time" :class="{ short: lane.limit }" />
                <span v-if="lane.limit" class="limit"><b>10s limit</b></span>
                <span v-for="shard in [0, 1, 2]" :key="shard" class="shard" :class="{ late: lane.limit && shard === 2 }" :style="{ left: left(shard * 5 + 0.35) }">{{ shard }}</span>
            </div>
            <p class="end">{{ lane.end }}</p>
        </div>
        <figcaption>Three shards logging in, 5 seconds apart. That's the pace Discord normally allows.</figcaption>
    </figure>
</template>

<style scoped>
.timeline { margin: 24px 0; padding: 26px 28px 24px; border-radius: 28px; background: var(--vp-c-bg-soft); }
.timeline p { margin: 0; line-height: 1.5; }
.lane + .lane { margin-top: 26px; }
.name { font-weight: 700; }
.track { position: relative; height: 44px; margin: 30px 0 8px; }
.lane:last-of-type .track { margin-top: 10px; }
.time { position: absolute; inset: 8px 0; border-radius: 999px; background: #69a24a; }
.time.short { right: 33.333%; border-radius: 999px 0 0 999px; }
.limit { position: absolute; left: 66.666%; top: -4px; bottom: -4px; border-left: 3px dashed var(--vp-c-brand-1); }
.limit b { position: absolute; bottom: 100%; left: 0; transform: translateX(-50%); font-size: 14px; white-space: nowrap; color: var(--vp-c-brand-1); }
.shard { position: absolute; top: 4px; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #0e4029; color: #f1f8e6; font-weight: 700; }
.shard.late { background: var(--vp-c-bg-soft); color: var(--vp-c-brand-1); box-shadow: inset 0 0 0 3px var(--vp-c-brand-1); }
.end, figcaption { font-size: 15px; }
figcaption { margin-top: 22px; color: var(--vp-c-text-2); }
</style>
