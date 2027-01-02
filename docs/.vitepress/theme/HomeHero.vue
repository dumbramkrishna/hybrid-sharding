<script setup lang="ts">
import { withBase } from 'vitepress';
import { ref } from 'vue';

const install = 'pnpm add seedcord-plugin-sharding';
const button = ref('Copy');
async function copy(): Promise<void> {
    // Browsers only allow this on a secure page.
    button.value = await navigator.clipboard.writeText(install).then(() => 'Copied', () => "Can't copy");
    setTimeout(() => (button.value = 'Copy'), 2000);
}
</script>

<template>
    <header class="hero">
        <div class="words">
            <h1>Too many servers? <em>Slice it.</em></h1>
            <p>Discord makes big bots split up. This plugin cuts your <a href="https://seedcord.org">seedcord</a> bot into shards and spreads them over a few processes, without changing your handlers.</p>
            <div class="install">
                <code>{{ install }}</code>
                <button class="plain" type="button" aria-live="polite" @click="copy">{{ button }}</button>
            </div>
            <div class="links">
                <a class="push main" :href="withBase('/getting-started')">Get started</a>
                <a class="push" :href="withBase('/how-it-works')">How it works</a>
            </div>
        </div>
        <div class="melon"><img :src="withBase('/mark.svg')" alt="" width="440" height="428" /></div>
    </header>
</template>

<style scoped>
.hero { display: grid; gap: 48px; align-items: center; max-width: 1180px; margin: 0 auto; padding: 48px 24px 56px; }
.words { min-width: 0; }
h1 { font-family: var(--font-display); font-size: clamp(44px, 6.6vw, 80px); font-weight: 600; line-height: 1; letter-spacing: -0.035em; text-wrap: balance; }
h1 em { font-style: normal; color: var(--vp-c-brand-1); }
.words p { max-width: 31em; margin: 24px 0 28px; font-size: 19px; line-height: 1.6; }
.words p a { color: var(--link); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.links { display: flex; flex-wrap: wrap; gap: 16px; }
.install { display: flex; align-items: center; gap: 14px; width: fit-content; max-width: 100%; margin-bottom: 24px; padding: 5px 5px 5px 16px; border-radius: 3px; background: var(--seed); color: var(--pith); }
.install code { overflow-x: auto; font-family: var(--vp-font-family-mono); font-size: 15px; white-space: nowrap; }
.install button { flex: none; padding: 5px 14px; border-radius: 2px; background: #4b5343; font-size: 15px; font-weight: 700; }
.install button:hover { background: #5d6454; }
@media (max-width: 479px) { .install { padding-left: 12px; gap: 6px; } .install code { font-size: 12px; } .install button { padding: 5px 12px; } }
.melon { display: grid; place-items: center; box-sizing: border-box; width: calc(100% - 10px); aspect-ratio: 1.25; border: 2px solid var(--line); background: #0e4029 url('./rind.svg') center / cover; box-shadow: 10px 10px 0 var(--rind); }
.melon img { width: 74%; height: auto; }
@media (max-width: 959px) { .melon { max-width: 440px; } }
@media (min-width: 960px) { .hero { grid-template-columns: 1.15fr 1fr; padding: 72px 32px 88px; } }
</style>
