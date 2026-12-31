<script setup lang="ts">
import RindEdge from './RindEdge.vue';
</script>

<template>
    <footer class="site-footer">
        <RindEdge />
        <div class="flesh-part"><div>
            <p class="big">Down to the seeds.</p>
            <p>
                MIT licensed. A community plugin that isn't affiliated with seedcord.<br />
                <a href="https://github.com/dumbramkrishna/hybrid-sharding">GitHub</a>
                <a href="https://github.com/dumbramkrishna/hybrid-sharding/issues">Report a problem</a>
                <a href="https://seedcord.org/guide/">seedcord guide</a>
            </p>
        </div></div>
    </footer>
</template>

<style scoped>
/* The bottom of the slice: a pale ring, then flesh with seeds. */
.site-footer { position: relative; margin-top: 40px; color: #1f140c; }
.flesh-part { margin-top: -1px; background: #f24e35 url('./seeds.svg') 0 0 / 300px; }
.flesh-part > div { max-width: 1180px; margin: 0 auto; padding: 20px 24px 48px; text-align: center; }
.big { margin: 0 0 12px; font-family: var(--font-display); font-size: clamp(38px, 5vw, 60px); line-height: 1.1; }
p { line-height: 1.8; }
a { display: inline-block; margin: 0 10px; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
a:hover { text-decoration-thickness: 3px; }
@media (min-width: 960px) { .site-footer { z-index: 50; } }
</style>
