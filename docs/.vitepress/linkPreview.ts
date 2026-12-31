import { existsSync } from 'node:fs';

import { ActionRow, Container, h, LinkButton, MediaGallery, MediaGalleryItem, TextDisplay, toComponentEmbedJson } from 'discord-component-embed';

import type { HeadConfig, PageData } from 'vitepress';

const site = 'https://dumbramkrishna.github.io/hybrid-sharding/';
const repo = 'https://github.com/dumbramkrishna/hybrid-sharding';

/** What a link to this page looks like when someone shares it: a card on Discord, Open Graph elsewhere. */
export function linkPreview({ relativePath, title, description }: PageData): HeadConfig[] {
    if (relativePath === '404.md') return [];
    const home = relativePath === 'index.md';
    const url = home ? site : site + relativePath.replace(/\.md$/, '');
    const name = home ? 'hybrid sharding' : title;

    // Each page has its own banner in public/og. A page without one gets the home banner.
    const ownBanner = `og/${relativePath.replace(/\.md$/, '.png')}`;
    const banner = site + (existsSync(new URL(`../public/${ownBanner}`, import.meta.url)) ? ownBanner : 'og.png');
    const alt = `${name}, next to a watermelon cut into six slices`;

    const buttons = home
        ? [
              h(LinkButton, { url: `${site}getting-started`, label: 'Get started' }),
              h(LinkButton, { url: `${site}sizing`, label: 'Choose a size' }),
              h(LinkButton, { url: repo, label: 'GitHub' })
          ]
        : [h(LinkButton, { url, label: 'Read' }), h(LinkButton, { url: repo, label: 'GitHub' })];
    const card = h(
        Container,
        { accentColor: 0xf24e35 },
        h(MediaGallery, null, h(MediaGalleryItem, { url: banner, description: alt })),
        h(TextDisplay, null, `## [${name}](${url})\n${description}`),
        h(TextDisplay, null, home ? '-# A community plugin for seedcord' : '-# hybrid sharding for seedcord'),
        h(ActionRow, null, ...buttons)
    );

    const property = (key: string, content: string): HeadConfig => ['meta', { property: key, content }];
    return [
        ['script', { id: 'discord:component-embed', type: 'application/vnd.discord.component-embed+json' }, toComponentEmbedJson(card)],
        property('og:type', home ? 'website' : 'article'),
        property('og:site_name', 'hybrid sharding'),
        property('og:title', name),
        property('og:description', description),
        property('og:url', url),
        property('og:image', banner),
        property('og:image:width', '1200'),
        property('og:image:height', '630'),
        property('og:image:alt', alt),
        ['meta', { name: 'twitter:card', content: 'summary_large_image' }]
    ];
}
