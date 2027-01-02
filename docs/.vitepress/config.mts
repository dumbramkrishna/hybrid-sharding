import { defineConfig } from 'vitepress';

import { linkPreview } from './linkPreview';

const repo = 'https://github.com/dumbramkrishna/hybrid-sharding';

export default defineConfig({
    base: '/hybrid-sharding/',
    lang: 'en',
    title: 'hybrid sharding',
    description: 'Run a seedcord Discord bot as clusters of shards.',
    cleanUrls: true,
    head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/hybrid-sharding/mark.svg' }]],
    transformHead: ({ pageData }) => linkPreview(pageData),
    markdown: { theme: 'everforest-dark', container: { tipLabel: 'Tip', warningLabel: 'Careful' } },
    themeConfig: {
        logo: '/mark.svg',
        nav: [
            { text: 'Guide', link: '/getting-started', activeMatch: '^/(?!options|changelog)[a-z]' },
            { text: 'Options', link: '/options' },
            { text: 'Changelog', link: '/changelog' },
            { text: 'seedcord', link: 'https://seedcord.org/guide/' }
        ],
        sidebar: [
            {
                text: 'Start',
                items: [
                    { text: 'Getting started', link: '/getting-started' },
                    { text: 'Talking to every cluster', link: '/broadcasting' },
                    { text: 'Choosing a size', link: '/sizing' }
                ]
            },
            {
                text: 'Keep it running',
                items: [
                    { text: 'Running in production', link: '/production' },
                    { text: 'Updating without downtime', link: '/updating' },
                    { text: 'Several machines', link: '/machines' }
                ]
            },
            {
                text: 'Reference',
                items: [
                    { text: 'Options', link: '/options' },
                    { text: 'Troubleshooting', link: '/troubleshooting' },
                    { text: 'How it works', link: '/how-it-works' },
                    { text: 'Changelog', link: '/changelog' }
                ]
            }
        ],
        socialLinks: [{ icon: 'github', link: repo }],
        search: { provider: 'local' },
        outline: { level: [2, 3], label: 'On this page' },
        editLink: { pattern: `${repo}/edit/main/docs/:path`, text: 'Edit this page on GitHub' }
    }
});
