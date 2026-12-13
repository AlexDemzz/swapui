import { Button } from "@swapui/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
import { Link } from "@tanstack/react-router";

export const NotFound = () => (
  <Empty className="min-h-[60vh]">
    <EmptyHeader>
      <EmptyTitle>This page doesn&apos;t exist</EmptyTitle>
      <EmptyDescription>
        The link may be old, or the frontend was removed.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button size="lg" render={<Link to="/" />}>
        Back to Explore
      </Button>
    </EmptyContent>
  </Empty>
);
