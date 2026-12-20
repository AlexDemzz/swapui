import { cn } from "@swapui/ui/lib/utils";
import type { ComponentProps } from "react";

// The one page layout for a frontend: the cover column stays in view, the details scroll beside it.
export const DetailPage = ({ className, ...props }: ComponentProps<"main">) => (
  <main
    className={cn(
      // A single auto track would grow to its widest content, such as the install command.
      "max-w-page mx-auto grid w-full flex-1 grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-6 pb-28 sm:px-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12",
      className
    )}
    {...props}
  />
);

export const DetailPageMedia = ({
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    className={cn(
      "flex min-w-0 flex-col gap-4 lg:sticky lg:top-22 lg:self-start",
      className
    )}
    {...props}
  />
);

export const DetailPageBody = ({
  className,
  ...props
}: ComponentProps<"div">) => (
  <div
    className={cn("flex min-w-0 flex-col gap-8 lg:pt-11", className)}
    {...props}
  />
);
