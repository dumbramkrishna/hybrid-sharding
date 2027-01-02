<template>
    <figure class="handover card">
        <p class="name">Old cluster</p>
        <div class="track"><span class="works" style="width: 62%">answers</span><span class="rest" style="width: 20%">stops</span></div>
        <p class="name">Replacement</p>
        <div class="track"><span class="rest" style="width: 42%; margin-left: 20%">connects</span><span class="works" style="width: 38%">answers</span></div>
        <figcaption>The replacement connects while the old cluster still works, then takes over. Not to scale.</figcaption>
    </figure>
</template>

<style scoped>
.handover .name { margin: 0 0 8px; font-weight: 700; line-height: 1.5; }
.track { display: flex; margin-bottom: 22px; }
.track span { box-sizing: border-box; padding: 9px 4px; border-radius: 2px; text-align: center; font-size: 15px; font-weight: 600; line-height: 1.3; white-space: nowrap; }
.works { background: var(--rind); color: #0b1f15; }
.rest { box-shadow: inset 0 0 0 2px var(--rind); }
figcaption { font-size: 15px; line-height: 1.6; color: var(--vp-c-text-2); }
@media (max-width: 639px) { .track span { font-size: 13px; } }
</style>
