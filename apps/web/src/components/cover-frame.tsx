import type { CoverState } from "@swapui/db/catalog-values";

export const QUEUED_CAPTION = "Waiting for a preview slot";

const stateCaptions: Partial<Record<CoverState, string>> = {
  pending: "Generating the preview",
  failed: "Preview couldn't be generated",
};

interface CoverFrameProps {
  state: CoverState;
  src: string | null;
  alt?: string;
  eager?: boolean;
  queued?: boolean;
}

export const CoverFrame = ({
  state,
  src,
  alt = "",
  eager = false,
  queued = false,
}: CoverFrameProps) => {
  const showImage = src !== null && state === "generated";
  const caption =
    queued && state === "pending"
      ? QUEUED_CAPTION
      : (stateCaptions[state] ?? stateCaptions.pending);
  return (
    <div className="cover-frame">
      <div className="cover-window @container" data-state={state}>
        {showImage ? (
          <img
            src={src}
            alt={alt}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="text-muted-foreground hidden text-xs @3xs:inline">
            {caption}
          </span>
        )}
      </div>
    </div>
  );
};
