import DefaultTheme from 'vitepress/theme-without-fonts';

import ShardCalculator from './ShardCalculator.vue';

import type { Theme } from 'vitepress';

import '@fontsource-variable/space-grotesk';
import './style.css';

export default {
    extends: DefaultTheme,
    enhanceApp({ app }) {
        app.component('ShardCalculator', ShardCalculator);
    }
} satisfies Theme;
