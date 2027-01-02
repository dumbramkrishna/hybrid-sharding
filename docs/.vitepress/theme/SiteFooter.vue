<template>
    <footer class="site-footer"><div>
        <p class="big">Down to the seeds.</p>
        <p>
            MIT licensed. A community plugin that isn't affiliated with seedcord.<br />
            <a class="plain" href="https://github.com/dumbramkrishna/hybrid-sharding">GitHub</a>
            <a class="plain" href="https://www.npmjs.com/package/seedcord-plugin-sharding">npm</a>
            <a class="plain" href="https://github.com/dumbramkrishna/hybrid-sharding/issues">Report a problem</a>
            <a class="plain" href="https://seedcord.org/guide/">seedcord guide</a>
        </p>
    </div></footer>
</template>

<style scoped>
/* The bottom of the slice: flesh with seeds. */
.site-footer { position: relative; border-top: 1px solid var(--line); background: #f24e35 url('./seeds.svg') 0 0 / 300px; color: #1f140c; }
.site-footer > div { max-width: 1180px; margin: 0 auto; padding: 44px 24px 48px; text-align: center; }
.big { margin: 0 0 12px; font-family: var(--font-logo); font-size: clamp(38px, 5vw, 60px); line-height: 1.1; }
p { line-height: 1.8; }
a { display: inline-block; margin: 0 10px; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
a:hover { text-decoration-thickness: 3px; }
.plain:focus-visible { outline-color: #1f140c; }
@media (min-width: 960px) { .site-footer { z-index: 50; } }
</style>
