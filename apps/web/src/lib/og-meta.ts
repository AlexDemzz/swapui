import {
  SITE_NAME,
  SITE_URL,
  authorUrl,
  installCommand,
  labelFor,
} from "./frontends";
import type { Frontend } from "./frontends";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
// Bump when the OG template layout changes so social caches refresh automatically.
const OG_TEMPLATE_VERSION = "1";

const WHITESPACE = /\s+/gu;
const SENTENCE_END = /[.!?]$/u;
const MENTIONS_T3_CODE = /\bt3\s*code\b/iu;

const MAX_PAGE_TITLE = 68;
const MAX_SOCIAL_TITLE = 65;
const MAX_META_DESCRIPTION = 160;
const MIN_DESCRIPTION_BEFORE_CTA = 56;

export type OgFrontend = Pick<
  Frontend,
  | "slug"
  | "title"
  | "description"
  | "kind"
  | "area"
  | "authorHandle"
  | "coverUrl"
  | "sourceUrl"
  | "addedAt"
>;

const cleanText = (text: string) => text.replaceAll(WHITESPACE, " ").trim();

export const truncateText = (text: string, maxLength: number) => {
  const clean = cleanText(text);
  if (clean.length <= maxLength) {
    return clean;
  }
  const slice = clean.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut =
    lastSpace >= Math.floor(maxLength * 0.6)
      ? slice.slice(0, lastSpace)
      : slice;
  return `${cut.replace(/[,;:\-–—\s]+$/u, "")}…`;
};

export const itemTypeLabel = (item: Pick<Frontend, "kind">) =>
  labelFor(item.kind);

const ensureSentenceEnd = (text: string) =>
  SENTENCE_END.test(text) ? text : `${text}.`;

/**
 * SEO-focused document <title>: front-loads the listing title, adds the T3 Code
 * Theme/Component keyword when it fits cleanly, and appends the swapUI brand.
 */
export const itemPageTitle = (item: Pick<Frontend, "title" | "kind">) => {
  const title = cleanText(item.title);
  const type = itemTypeLabel(item);
  const qualifier = MENTIONS_T3_CODE.test(title) ? type : `T3 Code ${type}`;
  const full = `${title} — ${qualifier} · ${SITE_NAME}`;
  if (full.length <= MAX_PAGE_TITLE) {
    return full;
  }
  return `${title} · ${SITE_NAME}`;
};

/**
 * Social card og:title / twitter:title: omits the site name (platforms already show swapui.com)
 * and includes the T3 Code type + @authorHandle when length permits.
 */
export const itemSocialTitle = (
  item: Pick<Frontend, "title" | "kind" | "authorHandle">
) => {
  const title = cleanText(item.title);
  const type = itemTypeLabel(item);
  const qualifier = MENTIONS_T3_CODE.test(title) ? type : `T3 Code ${type}`;
  const withAuthor = `${title} — ${qualifier} by @${item.authorHandle}`;
  if (withAuthor.length <= MAX_SOCIAL_TITLE) {
    return withAuthor;
  }
  const withoutAuthor = `${title} — ${qualifier}`;
  if (withoutAuthor.length <= MAX_SOCIAL_TITLE) {
    return withoutAuthor;
  }
  return truncateText(title, MAX_SOCIAL_TITLE);
};

/**
 * Meta & social description: concise summary paired with the one-command CLI install CTA,
 * bounded to ~160 chars on a clean word boundary so search engines and social previews don't clip mid-word.
 */
export const itemMetaDescription = (
  item: Pick<Frontend, "slug" | "description" | "kind" | "authorHandle">
) => {
  const cta = `Install with ${installCommand(item.slug)}.`;
  const clean = cleanText(item.description);
  if (!clean) {
    return truncateText(
      `${itemTypeLabel(item)} for T3 Code by @${item.authorHandle}. ${cta}`,
      MAX_META_DESCRIPTION
    );
  }
  const sentence = ensureSentenceEnd(clean);
  const combined = `${sentence} ${cta}`;
  if (combined.length <= MAX_META_DESCRIPTION) {
    return combined;
  }
  const available = MAX_META_DESCRIPTION - cta.length - 1;
  if (available >= MIN_DESCRIPTION_BEFORE_CTA) {
    return `${truncateText(clean, available)} ${cta}`;
  }
  return truncateText(clean, MAX_META_DESCRIPTION);
};

// Fast deterministic 32-bit hash for cache-busting OG image URLs when item fields change.
const HASH_MODULO = 4_294_967_296;
const HASH_MULTIPLIER = 31;

const shortHash = (input: string) => {
  let hash = 2_166_136_261;
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    hash = (hash * HASH_MULTIPLIER + code) % HASH_MODULO;
  }
  return hash.toString(16).padStart(8, "0");
};

export const itemOgVersion = (
  item: Pick<
    Frontend,
    "slug" | "title" | "description" | "authorHandle" | "coverUrl"
  >
) =>
  shortHash(
    [
      OG_TEMPLATE_VERSION,
      item.slug,
      item.title,
      item.description,
      item.authorHandle,
      item.coverUrl ?? "",
    ].join("\0")
  );

export const itemOgImagePath = (item: Parameters<typeof itemOgVersion>[0]) =>
  `/og/${item.slug}.png?v=${itemOgVersion(item)}`;

export const itemOgImageUrl = (item: Parameters<typeof itemOgVersion>[0]) =>
  `${SITE_URL}${itemOgImagePath(item)}`;

export const itemOgImageAlt = (
  item: Pick<Frontend, "title" | "kind" | "authorHandle">
) =>
  `${cleanText(item.title)} — ${itemTypeLabel(item)} for T3 Code by @${item.authorHandle} on ${SITE_NAME}`;

export const itemStructuredData = (item: OgFrontend) => {
  const url = `${SITE_URL}/f/${item.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: item.title,
    description: itemMetaDescription(item),
    url,
    image: itemOgImageUrl(item),
    applicationCategory: "DeveloperApplication",
    operatingSystem: "macOS, Windows, Linux",
    datePublished: item.addedAt.toISOString(),
    ...(item.sourceUrl ? { downloadUrl: item.sourceUrl } : {}),
    author: {
      "@type": "Person",
      name: `@${item.authorHandle}`,
      url: authorUrl(item),
    },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    },
  };
};
