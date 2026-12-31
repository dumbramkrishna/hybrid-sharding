---
layout: home
description: Run a seedcord Discord bot as clusters of shards, and grow past 2,500 servers without rewriting your handlers.
hero:
    name: Slice your bot
    text: into clusters of shards.
    tagline: Hybrid sharding for seedcord gateway bots. Run a few shards in each process, and grow past 2,500 servers without rewriting your handlers.
    image:
        src: /mark.svg
        alt: A watermelon cut into six slices in two halves
    actions:
        - theme: brand
          text: Get started
          link: /getting-started
        - theme: alt
          text: How it works
          link: /how-it-works
features:
    - title: As many shards as you need
      details: seedcord's login has 10 seconds, which usually fits two shards. The plugin gives each cluster the time its shards take.
      link: /sizing
      linkText: Choose a size
    - title: Ask every cluster at once
      details: Run a typed function on all of them and get one result back from each. It works without clusters too.
      link: /broadcasting
      linkText: Talk to every cluster
    - title: Clean stops
      details: Every cluster finishes its work before it exits. If the manager crashes, its clusters stop themselves.
      link: /production
      linkText: Run in production
---
