import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@swapui/ui/components/button";
import * as DialogPrimitive from "@ui-sdk/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import * as React from "react";

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Dialog>) {
  return <DialogPrimitive.Dialog {...props} />;
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogTrigger>) {
  return <DialogPrimitive.DialogTrigger {...props} />;
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogClose>) {
  return <DialogPrimitive.DialogClose {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogBackdrop>) {
  return (
    <DialogPrimitive.DialogBackdrop
      className={cn(
        "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards fixed inset-0 bg-black/30 duration-100 supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      {...props}
    />
  );
}

const dialogContentVariants = cva(
  cn(
    "bg-popover text-popover-foreground data-open:animate-in data-open:fade-in-0 motion-safe:data-open:zoom-in-96 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards motion-safe:data-closed:zoom-out-96 ring-foreground/5 dark:ring-foreground/10 fixed top-1/2 left-1/2 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-4xl p-6 text-sm shadow-xl ring-1 duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] outline-none data-closed:duration-150 data-close-button:**:data-[slot=dialog-header]:pe-8 sm:max-w-md",
    // A sheet positions and moves itself, so drop the centered dialog's placement and zoom.
    "data-[presentation=sheet]:inset-x-0 data-[presentation=sheet]:top-auto data-[presentation=sheet]:bottom-0 data-[presentation=sheet]:left-0 data-[presentation=sheet]:max-h-[85svh] data-[presentation=sheet]:max-w-none data-[presentation=sheet]:translate-x-0 data-[presentation=sheet]:translate-y-0 data-[presentation=sheet]:animate-none data-[presentation=sheet]:overflow-y-auto data-[presentation=sheet]:overscroll-contain data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
  ),
  {
    variants: {
      variant: {
        // Scrolls rather than running off a short window.
        default: "max-h-[calc(100svh-2rem)] overflow-y-auto overscroll-contain",
        palette: "gap-0 overflow-hidden p-0 sm:max-w-2xl",
        media:
          "max-h-[calc(100svh-2rem)] overflow-y-auto overscroll-contain bg-transparent p-4 ring-0 sm:max-w-6xl md:p-8",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

const dialogOverlayVariants = {
  default: "",
  palette: "",
  media: "bg-background/70 supports-backdrop-filter:backdrop-blur-2xl",
} as const;

function DialogContent({
  className,
  children,
  showCloseButton = true,
  variant = "default",
  ...props
}: Omit<
  React.ComponentProps<typeof DialogPrimitive.DialogContent>,
  "children"
> & {
  children?: React.ReactNode;
  showCloseButton?: boolean;
} & VariantProps<typeof dialogContentVariants>) {
  return (
    <>
      <DialogOverlay className={dialogOverlayVariants[variant ?? "default"]} />
      <DialogPrimitive.DialogContent
        data-variant={variant}
        data-close-button={showCloseButton || undefined}
        className={cn(dialogContentVariants({ variant }), className)}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.DialogClose
            render={
              <Button
                variant="ghost"
                className="bg-secondary absolute top-4 right-4 after:absolute after:-inset-2.5"
                size="icon-sm"
              />
            }
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
            <span className="sr-only">Close</span>
          </DialogPrimitive.DialogClose>
        )}
      </DialogPrimitive.DialogContent>
    </>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.DialogClose render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.DialogClose>
      )}
    </div>
  );
}

const dialogTitleVariants = cva("font-medium", {
  variants: {
    size: {
      default: "text-base leading-snug",
      lg: "text-lg font-medium tracking-tight text-balance",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

function DialogTitle({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogTitle> &
  VariantProps<typeof dialogTitleVariants>) {
  return (
    <DialogPrimitive.DialogTitle
      className={cn(dialogTitleVariants({ size }), className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.DialogDescription>) {
  return (
    <DialogPrimitive.DialogDescription
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3",
        className
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogTitle,
  DialogTrigger,
};
