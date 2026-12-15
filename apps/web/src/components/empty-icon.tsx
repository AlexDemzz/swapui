import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { EmptyMedia } from "@swapui/ui/components/empty";
import { IconStack } from "@swapui/ui/components/icon-stack";

// Every empty state leads with the same layered illustration, carrying its own icon.
export const EmptyIcon = ({ icon }: { icon: IconSvgElement }) => (
  <EmptyMedia>
    <IconStack aria-hidden="true" className="h-24 w-22">
      <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5" />
    </IconStack>
  </EmptyMedia>
);
