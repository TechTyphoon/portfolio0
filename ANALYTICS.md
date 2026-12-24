# SEO files and analytics

## robots.txt and sitemap.xml

Both are written by `vite build` (the `techtyphoon-seo-files` plugin in `vite.config.js`), not kept by hand.

- A page goes in `sitemap.xml` only if it has no `noindex` and its canonical is `https://www.techtyphoon.me` + its clean URL.
- `<lastmod>` is taken from the page's own JSON-LD `dateModified` when it has one (the blog posts). Other pages have no `<lastmod>`. Update `dateModified` when you change a post's content.
- New `.html` pages in the root or in `blog/` are built automatically. Give them a canonical and they join the sitemap.
- `404.html` and `privacy.html` are `noindex` (meta tag plus an `X-Robots-Tag` header in `vercel.json`) and stay out of the sitemap.

`npm test` builds the site and checks titles, descriptions, H1s, canonicals, link previews, JSON-LD, internal links, the sitemap and robots.txt.

## Analytics (Google Analytics 4, off until a visitor agrees)

Checked on 22 December 2026: the live site is built with a measurement ID, so visitors see the banner.

Nothing is collected unless all of these are true:

1. The site was built with `VITE_GA_MEASUREMENT_ID` set to a GA4 measurement ID (`G-...`).
2. The page is served from `https://www.techtyphoon.me`. Localhost, `vercel.app` previews and the apex domain never load it.
3. The visitor pressed **Allow** on the banner (stored in `localStorage` as `tt-analytics-consent`).
4. Their browser doesn't send a Global Privacy Control signal.

Until then `gtag.js` is never requested. Visitors can change their choice on `/privacy`; turning it off disables the active tag across open tabs and clears the `_ga` cookies. Before sending, the site rechecks the stored choice, including after a back/forward cache restore.

### Switching it on

In Vercel, Project > Settings > Environment Variables, add `VITE_GA_MEASUREMENT_ID` with your ID and tick **Production only**, then redeploy. The ID is public (it ships in the page), so it is not a secret.

### Events

Every event carries `page_id`, a fixed ID for the page (`home`, `case_snappdf`, `post_pdf_redaction`, ... see `PAGE_IDS` in `js/analytics-core.js`). Unknown URLs are reported as `not_found` at `/404`.

| Event | When | Extra parameters |
| --- | --- | --- |
| `page_view` | once per page load, and once more on a back/forward cache restore | none |
| `case_study_open` | click on a link to a case study (`/circuitsaathi`, `/project`...`/project4`) from another page | `project_id`, `link_location` |
| `demo_open` | click on a live demo (circuitsaathi.tech, Carousel Studio) or first use of the homepage redaction illustration | `demo_id`, `link_location` |
| `contact_click` | click on the email address, LinkedIn or X | `method` (`email`, `linkedin`, `x`), `link_location` |
| `proof_open` | click through to GitHub or the Google Play listing. Interest in the work, not a lead | `method` (`github`, `google_play`), `link_location` |
| `resume_download` | click on a résumé link | `link_location` |

There is no contact form, so there is no `contact_submit`.

Google's own tag sends a page view while it starts, with the full address, even with `send_page_view: false`. So `js/analytics.js` keeps the tag disabled until 300 ms after it loads, then sends the clean page view. Don't remove that wait: without it every page counts twice.

What is never sent: full URLs, query strings, link targets, email addresses or anything typed. `page_location` is always the canonical clean URL and `page_referrer` is cut down to a page on this site or another site's origin. Parameters are filtered to short lowercase IDs. Repeated clicks within one second count once.

### GA4 property settings

Set these in GA4 so it doesn't collect more than the code sends:

- Admin > Data streams > your web stream > **Enhanced measurement: off** (it would add outbound clicks with full URLs, site search, form interactions and scroll events).
- Admin > Data collection: **Google signals off**, **granular location and device data off**.
- Admin > Data retention: **2 months**.
- Admin > Custom definitions: add event-scoped dimensions `page_id`, `project_id`, `demo_id`, `method`, `link_location`.
- Admin > Events: mark `contact_click` as a **key event**. Don't mark `proof_open` or `resume_download`: a click isn't an enquiry. A real lead is an email that arrives.

### Checking it without sending anything

- `npm test` runs the analytics in a simulated browser with a dummy ID and checks every event payload. Nothing leaves the machine.
- Local debug mode: run `npm run build && npm run preview`, open the site on localhost, run `localStorage.setItem("tt-analytics-debug", "1")` in the console and reload. The banner appears and events are printed to the console and kept in `window.__ttAnalyticsEvents`. Nothing is sent. Debug mode is ignored on www.techtyphoon.me.
- On the live site, after switching it on: GA4 Admin > DebugView, with the Google Analytics Debugger extension, or Reports > Realtime.

### Privacy notice

`/privacy` explains the above in plain words and has the Allow / Turn it off controls. It is linked from every page footer and from the banner. If you change what is collected, update that page.
