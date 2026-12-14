const NO_MATCH = -1;

// How closely a media range names a type: exact beats text/* beats */*.
const specificity = (range: string, type: string) => {
  if (range === type) {
    return 2;
  }
  if (range === `${type.split("/")[0]}/*`) {
    return 1;
  }
  if (range === "*/*") {
    return 0;
  }
  return NO_MATCH;
};

// The q-value an Accept header gives a media type, from the most specific range that covers it.
export const acceptQuality = (
  accept: string,
  type: string,
  { exactOnly = false } = {}
) => {
  let best = { rank: NO_MATCH, quality: 0 };
  for (const entry of accept.toLowerCase().split(",")) {
    const [range = "", ...params] = entry.split(";").map((part) => part.trim());
    const rank = specificity(range, type);
    if (rank > best.rank && (!exactOnly || rank === 2)) {
      const q = params.find((param) => param.startsWith("q="));
      const quality = q === undefined ? 1 : Number(q.slice(2));
      best = { rank, quality: Number.isFinite(quality) ? quality : 0 };
    }
  }
  return best.quality;
};

// Markdown only when the client names it and likes it at least as much as HTML, so browsers,
// which send text/html and */*, keep getting HTML.
export const prefersMarkdown = (accept: string | null) => {
  if (!accept) {
    return false;
  }
  const markdown = acceptQuality(accept, "text/markdown", { exactOnly: true });
  return markdown > 0 && markdown >= acceptQuality(accept, "text/html");
};
