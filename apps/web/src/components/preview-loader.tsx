import { useEffect, useRef } from "react";

import { startPreviewLoader } from "@/lib/preview-loader";

export const PreviewLoader = ({ waiting }: { waiting: boolean }) => {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) {
      return;
    }
    return startPreviewLoader(canvas.current, { waiting });
  }, [waiting]);

  return <canvas ref={canvas} aria-hidden="true" />;
};
