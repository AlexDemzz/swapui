import { Tick02Icon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@swapui/ui/components/button";
import { useEffect, useState } from "react";
import type { ComponentProps } from "react";

import { copyQuietly } from "@/lib/clipboard";

const CONFIRM_MS = 1200;

type CopyButtonProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  text: string;
  label: string;
  icon: IconSvgElement;
  onCopied?: () => void;
};

export const CopyButton = ({
  text,
  label,
  icon,
  onCopied,
  ...props
}: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Button
      {...props}
      onClick={async () => {
        if (await copyQuietly(text)) {
          setCopied(true);
          onCopied?.();
        }
      }}
    >
      <HugeiconsIcon
        icon={copied ? Tick02Icon : icon}
        strokeWidth={2}
        data-icon="inline-start"
      />
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
};
