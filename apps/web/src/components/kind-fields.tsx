import { replaceableAreas } from "@swapui/db/catalog-values";
import type { FrontendKind, ReplaceableArea } from "@swapui/db/catalog-values";
import {
  Field,
  FieldDescription,
  FieldTitle,
} from "@swapui/ui/components/field";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@swapui/ui/components/toggle-group";

import { labelFor } from "@/lib/frontends";

const kinds: FrontendKind[] = ["whole-ui", "layout", "component"];

// Theme, Layout or Component. Left unset on a submission, the preview suggests one.
export const KindField = ({
  id,
  value,
  onChange,
  optional,
}: {
  id: string;
  value: FrontendKind | null;
  onChange: (kind: FrontendKind | null) => void;
  optional: boolean;
}) => (
  <Field aria-labelledby={`${id}-title`}>
    <FieldTitle id={`${id}-title`}>Kind</FieldTitle>
    <ToggleGroup
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      variant="chip"
      spacing={1.5}
      deselectable={optional}
      value={value ? [value] : []}
      onValueChange={([next]) =>
        onChange(kinds.find((kind) => kind === next) ?? null)
      }
      className="flex-wrap"
    >
      {kinds.map((kind) => (
        <ToggleGroupItem key={kind} value={kind}>
          {labelFor(kind)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
    <FieldDescription id={`${id}-description`}>
      A Theme restyles everything, a Layout restructures the whole app, a
      Component changes one area.
      {optional ? " Left unset, the preview suggests one." : null}
    </FieldDescription>
  </Field>
);

// What a Layout takes over, so the builder and the CLI can say so. Nothing is blocked for it.
export const ReplacesField = ({
  id,
  value,
  onChange,
}: {
  id: string;
  value: ReplaceableArea[];
  onChange: (areas: ReplaceableArea[]) => void;
}) => (
  <Field aria-labelledby={`${id}-title`}>
    <FieldTitle id={`${id}-title`}>Replaces</FieldTitle>
    <ToggleGroup
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      multiple
      variant="chip"
      spacing={1.5}
      value={value}
      onValueChange={(next) =>
        onChange(replaceableAreas.filter((area) => next.includes(area)))
      }
      className="flex-wrap"
    >
      {replaceableAreas.map((area) => (
        <ToggleGroupItem key={area} value={area}>
          {labelFor(area)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
    <FieldDescription id={`${id}-description`}>
      The areas your Layout takes over. Components there may only show in its
      stock mode; nothing is blocked.
    </FieldDescription>
  </Field>
);
