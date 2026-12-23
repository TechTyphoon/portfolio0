# Design rules for techtyphoon.me

**Who it's for:** people hiring an AI software engineer. Second: people who need something built, and readers who arrive from a blog post.
**What they should do:** open a project, check a claim, then write to hello@techtyphoon.me.
**Idea:** every project shows one decision and a way to check it. The site should feel like a tidy workbench: real screens, real code, plain words.

## The signature: the ink bar
SnapPDF started from a black bar that hides text badly. On this site the bar does the opposite: it marks what you can check.
- `.ink-tag`: the "Check it" and "Check it yourself" labels. Nothing else. It is a short bar beside the words, not a filled box, so it can't be mistaken for a button.
- `.ink-bar`: the missing address on the 404 page.
- A 3px bar marks the current page in the menu.

Don't use it as decoration. If a bar doesn't point to a check, leave it out.

## Type
- Inter Tight 400, 500 and 600 for everything people read. Served from `/fonts`.
- JetBrains Mono only for code, terminal output, times in a log, and the sample document in the demo. Not for labels, captions or the footer.
- Sentence case. No italics for effect, no small capital labels.
- One `h1` per page. Section labels are real headings (`<h2 class="label">`).
- Smallest text is 14px, apart from code, log times, diagrams and the sample document.

## Colour
All colours are variables at the top of `css/site.css`, with a light and a dark value.
- Orange `--accent` is for controls and marks. For orange **text** use `--accent-ink`, which passes 4.5:1.
- `--ok` and `--warn` are for text in the incident timelines. Use a variable, not a hex value (the terminal mock-ups are the exception).

## Layout
- 1280px maximum width, `--pad` at the sides, thin lines between sections.
- Radius: 2px for bars, 4 to 8px for controls, 10 to 12px for images and panels. No pills.
- Must work at 320px, with text at 200%, and without JavaScript.
- Anything you tap is at least 24px, and main controls are 44px.

## Pictures
- Show the product before its code. Only real screenshots, and say when a document is a sample.
- Pages use WebP with an 800px version. Link previews use JPG.
- Post covers repeat the title, so they are used only as link previews, never on the page.

## Motion
- Only as feedback: hover, press, theme change. Nothing fades in on scroll. `prefers-reduced-motion` turns it off.

## Words
- Plain and specific. No claims that can't be checked, no invented numbers, no testimonials that don't exist.
- CircuitSaathi: say "founder and developer". Don't write "solo" or "alone".
