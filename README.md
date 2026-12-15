# cispn.in

Personal profile page — glass card over a fullscreen video backdrop, live Discord avatar/status, real view counter, and social links.

## Stack

- React + TypeScript
- Vite
- Plain CSS (no UI framework)
- [Lanyard](https://github.com/Phineas/lanyard) for live Discord presence

## Structure

```
src/
  App.tsx    — page, entry overlay, Discord presence hook
  config.ts  — name, tagline, socials, background
  index.css  — all styling
public/
  bg.mp4     — background video
```

## Editing

Everything you'd change day to day lives in `src/config.ts`: display name, tagline, Discord ID, avatar fallback, background file, and the social links array.

Swap `public/bg.mp4` for a new backdrop (H.264 MP4, muted loop works best).

## Run

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

Output goes to `dist/`.

## Author

**CisPn** — [github.com/cispn](https://github.com/cispn)
