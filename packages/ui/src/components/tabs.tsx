"use client";

import * as TabsPrimitive from "@ui-sdk/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import * as React from "react";

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tabs>) {
  return (
    <TabsPrimitive.Tabs
      orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list text-muted-foreground relative inline-flex w-fit items-center justify-center gap-1.5 rounded-full bg-transparent group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:rounded-2xl data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "p-0",
        line: "p-[3px]",
      },
      size: {
        default: "group-data-horizontal/tabs:h-9",
        lg: "group-data-horizontal/tabs:h-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function TabsList({
  className,
  variant = "default",
  size = "default",
  children,
  ...props
}: Omit<React.ComponentProps<typeof TabsPrimitive.TabsList>, "children"> &
  VariantProps<typeof tabsListVariants> & { children?: React.ReactNode }) {
  return (
    <TabsPrimitive.TabsList
      data-variant={variant}
      data-size={size}
      className={cn(tabsListVariants({ size, variant }), className)}
      {...props}
    >
      {children}
      {variant === "line" ? null : <TabsIndicator />}
    </TabsPrimitive.TabsList>
  );
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsTab>) {
  return (
    <TabsPrimitive.TabsTab
      className={cn(
        "text-foreground/60 hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:text-muted-foreground dark:hover:text-foreground relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-2 rounded-full border border-transparent px-3 py-1 text-sm font-medium whitespace-nowrap transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:rounded-2xl group-data-vertical/tabs:px-3 group-data-vertical/tabs:py-1.5 focus-visible:ring-[3px] focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "z-10 group-data-[size=lg]/tabs-list:px-4 group-data-[variant=default]/tabs-list:px-3",
        "group-has-data-[slot=tabs-indicator]/tabs-list:after:hidden group-has-data-[slot=tabs-indicator]/tabs-list:data-[selected]:border-transparent group-has-data-[slot=tabs-indicator]/tabs-list:data-[selected]:bg-transparent dark:group-has-data-[slot=tabs-indicator]/tabs-list:data-[selected]:border-transparent dark:group-has-data-[slot=tabs-indicator]/tabs-list:data-[selected]:bg-transparent",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent",
        "data-[selected]:bg-segment data-[selected]:text-foreground dark:data-[selected]:text-foreground",
        "after:bg-foreground after:absolute after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-[selected]:after:opacity-100",
        className
      )}
      {...props}
    />
  );
}

const tabsIndicatorVariants = cva(
  "ease-out-strong pointer-events-none absolute top-0 left-0 w-(--active-tab-width) translate-x-(--active-tab-left) transition-all duration-200 not-data-visible:opacity-0 in-data-[activation-direction=none]:transition-none motion-reduce:transition-none",
  {
    variants: {
      variant: {
        field:
          "bg-accent border-border h-(--active-tab-height) translate-y-(--active-tab-top) rounded-full border",
        line: "bg-foreground top-auto bottom-0 h-0.5 rounded-full",
      },
    },
    defaultVariants: {
      variant: "field",
    },
  }
);

// Slides to the selected tab by itself: ui-sdk measures it into the --active-tab-* variables.
function TabsIndicator({
  className,
  variant = "field",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsIndicator> &
  VariantProps<typeof tabsIndicatorVariants>) {
  return (
    <TabsPrimitive.TabsIndicator
      className={cn(tabsIndicatorVariants({ variant }), className)}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.TabsPanel>) {
  return (
    <TabsPrimitive.TabsPanel
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsIndicator,
  TabsContent,
  tabsListVariants,
};
