# leandroduarte.dev

**Source for [leandroduarte.dev](https://leandroduarte.dev), built with Astro, Tailwind and GSAP, on Cloudflare.**

[![leandroduarte.dev](.github/screenshot.png)](https://leandroduarte.dev)

One page, read top to bottom as one story. A line-art figure runs, skates, bikes and rockets across the loading screen; the text reveals word by word as you scroll; on desktop, the timeline walks him across a line-art globe.

## Built with

- [Astro](https://astro.build): static output, image optimisation
- [Tailwind CSS](https://tailwindcss.com) v4
- [GSAP](https://gsap.com) + ScrollTrigger for the scroll animations, [Lenis](https://lenis.darkroom.engineering) for smooth scrolling
- [Cloudflare Workers](https://workers.cloudflare.com) static assets, built and deployed by Workers Builds

## Run it

```bash
nvm use        # Node 22, see .nvmrc
npm ci
npm run dev    # http://localhost:4321
npm run build  # -> dist/
```

`scripts/generate-og-*.cjs` regenerate the social preview images in `public/`.

## Forking

Yes for the code: it's MIT, so keep the LICENSE notice. A link back to [leandroduarte.dev](https://leandroduarte.dev) is appreciated. The words, photos, videos and CV are not part of that licence; replace them with your own. See [LICENSE](LICENSE).
