<script setup lang="ts">
import { withBase } from 'vitepress';

import RindEdge from './RindEdge.vue';
</script>

<template>
    <header class="hero">
        <div class="inside">
            <div class="words">
                <h1>Too many servers? Slice it.</h1>
                <p>Discord makes big bots split up. This plugin cuts your seedcord bot into shards and spreads them over a few processes, without changing your handlers.</p>
                <div class="links">
                    <a class="main" :href="withBase('/getting-started')">Get started</a>
                    <a :href="withBase('/how-it-works')">How it works</a>
                </div>
            </div>
            <img :src="withBase('/mark.svg')" alt="" width="440" height="428" />
        </div>
        <RindEdge down />
    </header>
</template>

<style scoped>
.hero { background: #0e4029 url('./rind.svg') repeat-x center bottom / auto 100%; color: #f1f8e6; }
.inside { display: grid; gap: 48px; align-items: center; max-width: 1180px; margin: 0 auto; padding: 56px 24px 40px; }
h1 { font-family: var(--font-display); font-size: clamp(46px, 7.4vw, 92px); line-height: 0.98; text-wrap: balance; }
.words p { max-width: 31em; margin: 24px 0 32px; font-size: 19px; line-height: 1.6; }
.links { display: flex; flex-wrap: wrap; gap: 12px; }
.links a { padding: 13px 26px; border-radius: 999px; background: #f1f8e6; color: #0e4029; font-weight: 700; transition: background 0.15s; }
.links a:hover { background: #fff; }
.links .main { background: #f24e35; color: #1f140c; }
.links .main:hover { background: #ff6a52; }
.links a:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.inside img { width: min(100%, 440px); height: auto; margin: 0 auto; }
@media (max-width: 959px) { .inside img { width: 240px; } }
@media (min-width: 960px) { .inside { grid-template-columns: 1.1fr 1fr; padding: 64px 32px 48px; } }
</style>
