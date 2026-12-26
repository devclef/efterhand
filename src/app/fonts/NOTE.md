# Self-hosted font

Efterhand bundles one typeface, Geist.

- `Geist-Variable.woff2` is Geist as a variable `wght` font. It is the
  unmodified file from the `geist` npm package, version 1.10.0.
- Its licence is the SIL Open Font License 1.1, kept beside it in
  `Geist-OFL.txt`. Copyright 2023 Vercel, in collaboration with basement.studio.

The file is served only from the app's own origin. Nothing is fetched from
Google Fonts, a CDN or any other host, so the `font-src 'self'` Content
Security Policy holds (see `tech.md`).

It is loaded by `next/font/local` in `src/app/layout.tsx` and
`src/app/global-error.tsx`. Never reference it from a remote URL.
