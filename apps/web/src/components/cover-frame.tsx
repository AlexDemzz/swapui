import type { CoverState } from "@swapui/db/catalog-values";

const stateCaptions: Partial<Record<CoverState, string>> = {
  pending: "Generating the preview",
  failed: "Preview couldn't be generated",
};

interface CoverFrameProps {
  state: CoverState;
  src: string | null;
  alt?: string;
  eager?: boolean;
}

export const CoverFrame = ({
  state,
  src,
  alt = "",
  eager = false,
}: CoverFrameProps) => {
  const showImage = src !== null && state === "generated";
  return (
    <div className="cover-frame">
      <div
        className="cover-window @container"
        data-state={showImage ? state : "pending"}
      >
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
            {stateCaptions[state] ?? stateCaptions.pending}
          </span>
        )}
      </div>
    </div>
  );
};
