import { Unlink01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@swapui/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
} from "@swapui/ui/components/empty";
import { Link } from "@tanstack/react-router";

import { EmptyIcon } from "@/components/empty-icon";

export const NotFound = () => (
  <main className="flex flex-1 flex-col">
    <Empty className="min-h-[60svh]">
      <EmptyHeader>
        <EmptyIcon icon={Unlink01Icon} />
        {/* The page's only heading, styled as every other empty state's title. */}
        <h1
          data-slot="empty-title"
          className="text-lg font-medium tracking-tight"
        >
          This page doesn&apos;t exist
        </h1>
        <EmptyDescription>
          The link may be old, or the frontend was removed.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button shape="pill" render={<Link to="/" />}>
          Back to Explore
        </Button>
      </EmptyContent>
    </Empty>
  </main>
);
