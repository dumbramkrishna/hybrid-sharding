import DefaultTheme from 'vitepress/theme-without-fonts';
import { h } from 'vue';

import HomeHero from './HomeHero.vue';
import LoginTimeline from './LoginTimeline.vue';
import SiteFooter from './SiteFooter.vue';
import SizeCalculator from './SizeCalculator.vue';

import type { Theme } from 'vitepress';

import '@fontsource/bagel-fat-one';
import '@fontsource-variable/figtree';
import '@fontsource-variable/jetbrains-mono';
import './style.css';

export default {
    extends: DefaultTheme,
    Layout: () => h(DefaultTheme.Layout, null, { 'layout-bottom': () => h(SiteFooter) }),
    enhanceApp({ app }) {
        app.component('HomeHero', HomeHero);
        app.component('LoginTimeline', LoginTimeline);
        app.component('SizeCalculator', SizeCalculator);
    }
} satisfies Theme;
