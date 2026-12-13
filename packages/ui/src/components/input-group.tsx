import { Button } from "@swapui/ui/components/button";
import { Input } from "@swapui/ui/components/input";
import { Textarea } from "@swapui/ui/components/textarea";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import * as React from "react";

const inputGroupVariants = cva(
  "group/input-group border-input bg-muted hover:not-focus-within:bg-accent has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:border-ring has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:ring-ring has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:border-destructive has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-destructive relative flex h-7 w-full min-w-0 items-center rounded-md border transition-colors outline-none in-data-[slot=combobox-content]:focus-within:border-inherit in-data-[slot=combobox-content]:focus-within:ring-0 has-data-[align=block-end]:rounded-md has-data-[align=block-start]:rounded-md has-[textarea]:rounded-md has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:ring-2 has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-1 has-[[data-slot][aria-invalid=true]:focus-visible]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-2 has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5",
  {
    variants: {
      size: {
        default: "",
        lg: "h-9",
        // Addons sit concentric with a pill's round ends: the icon and the key are as far from
        // the side as from the top and bottom.
        xl: "h-12 *:data-[align=inline-end]:mr-0 *:data-[align=inline-end]:pr-[11px] *:data-[align=inline-start]:pl-3.5 *:data-[slot=input-group-control]:text-base [&_[data-slot=input-group-addon]_[data-slot=kbd]]:h-6 [&_[data-slot=input-group-addon]_[data-slot=kbd]]:min-w-6 [&_[data-slot=input-group-addon]_[data-slot=kbd]]:text-xs [&_[data-slot=input-group-addon]>svg:not([class*='size-'])]:size-4.5 has-[>[data-align=inline-start]]:[&>input]:pl-2",
      },
      shape: {
        default: "",
        pill: "rounded-full",
      },
      // No fill, border or focus ring: the surface around it shows focus when it should.
      variant: {
        default: "",
        ghost:
          "border-transparent bg-transparent hover:not-focus-within:bg-transparent has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:border-transparent has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:ring-0",
      },
    },
    defaultVariants: {
      size: "default",
      shape: "default",
      variant: "default",
    },
  }
);

function InputGroup({
  className,
  size = "default",
  shape = "default",
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupVariants>) {
  return (
    <div
      data-slot="input-group"
      data-shape={shape}
      role="group"
      className={cn(inputGroupVariants({ size, shape, variant }), className)}
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "text-muted-foreground **:data-[slot=kbd]:bg-muted-foreground/10 flex h-auto cursor-text items-center justify-center gap-1 py-2 text-xs/relaxed font-medium select-none group-data-[disabled=true]/input-group:opacity-50 **:data-[slot=kbd]:rounded-[calc(var(--radius-sm)-2px)] **:data-[slot=kbd]:px-1 **:data-[slot=kbd]:text-[0.625rem] group-data-[shape=pill]/input-group:**:data-[slot=kbd]:rounded-full [&>svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      align: {
        "inline-start":
          "order-first pl-2 has-[>button]:ml-[-0.275rem] has-[>kbd]:ml-[-0.275rem]",
        "inline-end":
          "order-last pr-2 has-[>button]:mr-[-0.275rem] has-[>kbd]:mr-[-0.275rem]",
        "block-start":
          "order-first w-full justify-start px-2 pt-2 group-has-[>input]/input-group:pt-2 [.border-b]:pb-2",
        "block-end":
          "order-last w-full justify-start px-2 pb-2 group-has-[>input]/input-group:pb-2 [.border-t]:pt-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  }
);

function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("button")) {
          return;
        }
        // Popups render in place, so clicks inside one opened from this
        // addon bubble here. Leave them to the popup.
        const popup = target.closest("[popover]");
        if (popup && e.currentTarget.contains(popup)) {
          return;
        }
        e.currentTarget.parentElement?.querySelector("input")?.focus();
      }}
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva(
  "flex items-center gap-2 rounded-md text-xs/relaxed shadow-none",
  {
    variants: {
      size: {
        xs: "h-5 gap-1 rounded-[calc(var(--radius-sm)-2px)] px-1 [&>svg:not([class*='size-'])]:size-3",
        sm: "gap-1",
        "icon-xs": "size-6 p-0 has-[>svg]:p-0",
        "icon-sm": "size-7 p-0 has-[>svg]:p-0",
      },
    },
    defaultVariants: {
      size: "xs",
    },
  }
);

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> &
  VariantProps<typeof inputGroupButtonVariants> & {
    type?: "button" | "submit" | "reset";
  }) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "text-muted-foreground flex items-center gap-2 text-xs/relaxed [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>) {
  return (
    <Input
      // The group's focus and invalid styles find its control by this slot.
      render={<input data-slot="input-group-control" />}
      className={cn(
        "flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 hover:not-focus-within:bg-transparent focus-visible:ring-0 aria-invalid:ring-0 aria-invalid:focus-visible:ring-0 dark:bg-transparent",
        className
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({
  className,
  ...props
}: React.ComponentProps<"textarea">) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent py-2 shadow-none ring-0 hover:not-focus-within:bg-transparent focus-visible:ring-0 aria-invalid:ring-0 aria-invalid:focus-visible:ring-0 dark:bg-transparent",
        className
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};
