# TechTyphoon: guide for coding agents

Portfolio site of Mahendra Reddy, live at https://www.techtyphoon.me. Plain HTML, CSS and JavaScript, built with Vite and hosted on Vercel. No framework.

## Layout
- `*.html` in the root and `blog/*.html`: one file per page. `vite.config.js` picks up new ones automatically.
- `css/site.css`: all styles, light and dark themes included.
- `js/main.js`: menu, theme button, clock and the homepage demos. `js/analytics.js` and `js/analytics-core.js`: analytics that load only after consent (see `ANALYTICS.md`).
- `public/`: images and other files served as they are. `public/ba543e1a2caf9d0d1a45c232d1402a4c.txt` is the IndexNow key. Nothing links to it, but keep it.
- `public/fonts/`: Inter Tight and JetBrains Mono, with their open licences.
- `tests/`: Node tests. They build the site into a temp folder.

## Commands
- `npm install`, then `npm run dev` to work locally.
- `npm run build` writes `dist/`, including `sitemap.xml` and `robots.txt`. Don't write those two by hand.
- `npm test` must pass before a change is merged.

## Rules
- Read `DESIGN.md` before changing how anything looks.
- Pages use WebP images with an 800px version. Keep a JPG only where a link preview (`og:image`) needs it.
- The header, footer and Person JSON-LD are repeated in every page. Change them in all pages at once.
- Use clean internal links (`/work`, not `/work.html`).
- Each page needs one `h1`, its own title and description, a canonical URL and matching Open Graph and Twitter tags.
- A new page needs an entry in `PAGE_IDS` in `js/analytics-core.js`.
- If the job title changes, `public/global/og-image.jpg` has it as text too. After changing that image, raise the `?v=` number in every `og:image` and `twitter:image`, because LinkedIn keeps the old picture otherwise.

## Facts to keep right
- Title: AI software engineer. The site's main goal is a job; freelance comes second.
- CircuitSaathi: say "founder and developer". The repo is private, so don't say its code is public. Don't write "solo" or "alone".
- SnapPDF, BharatIntel, Finance Backend and Carousel Studio have public repos under github.com/TechTyphoon.
- Don't add numbers, clients or claims that can't be checked.
