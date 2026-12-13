import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@swapui/ui/components/input-group";
import { Kbd } from "@swapui/ui/components/kbd";
import { useEffect, useRef } from "react";

import { useHotkey } from "@/lib/use-hotkey";

export const FeedSearch = ({
  query,
  onQueryChange,
  className,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  className?: string;
}) => {
  const ref = useRef<HTMLInputElement>(null);
  useHotkey("/", () => ref.current?.focus());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // ⌘K / Ctrl+K is the reflex for search elsewhere; here it only focuses the field.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <search className={className}>
      <InputGroup size="lg" shape="pill">
        <InputGroupAddon>
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
        </InputGroupAddon>
        <InputGroupInput
          ref={ref}
          type="search"
          aria-label="Search themes and components"
          placeholder="Search…"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.blur();
            }
          }}
        />
        <InputGroupAddon align="inline-end" className="max-sm:hidden">
          <Kbd>/</Kbd>
        </InputGroupAddon>
      </InputGroup>
    </search>
  );
};
