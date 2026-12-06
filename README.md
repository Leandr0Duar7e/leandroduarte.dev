# leandroduarte.dev

**Source for [leandroduarte.dev](https://leandroduarte.dev), built with Astro, Tailwind and GSAP, on Cloudflare.**

[![leandroduarte.dev](.github/screenshot.png)](https://leandroduarte.dev)

One page, read top to bottom as one story: the text reveals word by word as you scroll, a stick figure walks the preloader, and a globe turns with the timeline.

## Built with

- [Astro](https://astro.build): static output, image optimisation
- [Tailwind CSS](https://tailwindcss.com) v4
- [GSAP](https://gsap.com) + ScrollTrigger for the scroll animations, [Lenis](https://lenis.darkroom.engineering) for smooth scrolling
- [Cloudflare Workers](https://workers.cloudflare.com) static assets, deployed by Workers Builds on push to `main`

## Run it

```bash
nvm use        # Node 22, see .nvmrc
npm ci
npm run dev    # http://localhost:4321
npm run build  # -> dist/
```

`scripts/generate-og-*.cjs` regenerate the social preview images in `public/`.

## Forking

Yes for the code, with credit: a link back to [leandroduarte.dev](https://leandroduarte.dev) is enough. My words, photos, videos, CV and logo are mine; replace them with your own. See [LICENSE](LICENSE).
