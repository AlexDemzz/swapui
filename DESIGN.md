# Design

- **Cards** are the image alone, then the title, one line of description, and a byline: 16px avatar, @handle and the date of the last update.
- **One gray**: `muted`, or `--muted-on-card` on a card, always solid.
- **Alignment**: on desktop, text aligns with the page gutter; on phones, boxes start on it.
- **Text** comes from catalog data, cut to length with CSS. Pages have no intro or tagline, SEO checks or not; `/submit` and `/login` only say what to do there.
- **Submit**: every button to `/submit` reads "Submit".
- **Empty states**: every `Empty` leads with `EmptyIcon`.
- **Frontends we make**: a Layout or Component is monochrome, since themes bring the color. A generated variant goes through the `emil-design-eng` skill before capture.
