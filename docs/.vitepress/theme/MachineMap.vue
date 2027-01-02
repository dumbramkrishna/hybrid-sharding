<script setup lang="ts">
import { computed, ref } from 'vue';

// What a spare does when a machine disappears, one step per click.
const steps = [
    { b: 'on', c: 'spare', says: 'server-a and server-b run the bot. server-c is a spare.', next: 'Unplug server-b' },
    { b: 'off', c: 'spare', says: 'server-b is gone. The bridge keeps its shards for a minute, in case it comes back.', next: 'Wait a minute' },
    { b: 'off', c: 'on', says: 'server-c takes over the same shards. server-a never stopped.', next: 'Plug server-b back in' },
    { b: 'spare', c: 'on', says: 'server-b starts again and is the spare now.', next: 'Start over' }
] as const;
const at = ref(0);
const step = computed(() => steps[at.value]!);
const machines = computed(() => [
    { name: 'server-a', state: 'on', shards: '0\u00a0to\u00a015' },
    { name: 'server-b', state: step.value.b, shards: '16\u00a0to\u00a031' },
    { name: 'server-c', state: step.value.c, shards: '16\u00a0to\u00a031' }
]);
const label = { off: 'offline', spare: 'waiting' };
</script>

<template>
    <figure class="map card">
        <p class="bridge">bridge</p>
        <ul>
            <li v-for="{ name, state, shards } in machines" :key="name" :class="state">
                <b>{{ name }}</b>
                <span>{{ state === 'on' ? `shards ${shards}` : label[state] }}</span>
            </li>
        </ul>
        <figcaption aria-live="polite">{{ step.says }}</figcaption>
        <button class="push" type="button" @click="at = (at + 1) % steps.length">{{ step.next }}</button>
    </figure>
</template>

<style scoped>
.map p, .map ul, .map li { margin: 0; padding: 0; list-style: none; line-height: 1.4; }
.map .bridge { width: fit-content; margin: 0 auto; padding: 8px 22px; border-radius: 3px; background: var(--seed); color: var(--pith); font-weight: 700; font-size: 16px; }
.map ul { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
/* The wires: one from the bridge, one across, and one down to each machine. */
.map ul::before { content: ''; position: absolute; top: 18px; left: calc(16.666% - 4px); right: calc(16.666% - 4px); border-top: 3px solid var(--rind); }
.map ul::after { content: ''; position: absolute; top: 0; left: calc(50% - 1.5px); height: 18px; border-left: 3px solid var(--rind); }
.map li { position: relative; margin-top: 40px; padding: 16px 8px; border-radius: 3px; text-align: center; font-size: 15px; }
.map li::before { content: ''; position: absolute; bottom: 100%; left: calc(50% - 1.5px); height: 22px; border-left: 3px solid var(--rind); }
.map li :is(b, span) { display: block; }
.map li.on { background: var(--flesh); color: #1f140c; }
.map li.spare { background: var(--vp-c-bg); box-shadow: inset 0 0 0 3px var(--rind); }
.map li.off { background: none; box-shadow: inset 0 0 0 2px var(--vp-c-border); color: var(--vp-c-text-2); }
.map li.off::before { border-left-style: dotted; border-color: var(--vp-c-border); }
figcaption { min-height: 3.2em; margin: 20px 0 14px; font-size: 16px; line-height: 1.6; }
.dark .map .bridge { background: var(--pith); color: var(--seed); }
@media (max-width: 639px) { .map ul { gap: 8px; } .map li { font-size: 14px; } }
</style>
