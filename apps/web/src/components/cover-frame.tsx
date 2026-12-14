import type { CoverState } from "@swapui/db/catalog-values";

import { PreviewLoader } from "./preview-loader";

export const QUEUED_CAPTION = "Queued";

const FAILED_CAPTION = "Preview couldn't be generated";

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
  const waiting = queued && state === "pending";
  const captions = [
    [waiting, QUEUED_CAPTION],
    [state === "failed", FAILED_CAPTION],
  ] as const;
  const caption = captions.find(([shown]) => shown)?.[1];
  return (
    <div className="cover-frame">
      <div className="cover-surface">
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
            <>
              {state === "pending" && <PreviewLoader waiting={waiting} />}
              {caption && (
                <span className="cover-caption text-muted-foreground hidden text-xs @3xs:inline">
                  {caption}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
