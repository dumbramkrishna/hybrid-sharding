<script setup lang="ts">
/** The curved edge of a melon. `down` closes the hero, and the other way up opens the footer. */
defineProps<{ down?: boolean }>();
</script>

<template>
    <svg class="edge" :class="{ down }" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true">
        <template v-if="down">
            <path fill="#69a24a" d="M0 91V0Q720 112 1440 0V91Z" />
            <path fill="#cfe8bd" d="M0 91V14Q720 138 1440 14V91Z" />
            <path class="page" d="M0 91V24Q720 156 1440 24V91Z" />
        </template>
        <template v-else>
            <path fill="#cfe8bd" d="M0 90V66Q720 -54 1440 66V90Z" />
            <path fill="#f24e35" d="M0 90V82Q720 -34 1440 82V90Z" />
        </template>
    </svg>
</template>

<style scoped>
.edge { display: block; width: 100%; height: clamp(36px, 6vw, 90px); }
.page { fill: var(--vp-c-bg); }
</style>
