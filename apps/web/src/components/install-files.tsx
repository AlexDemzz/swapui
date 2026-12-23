import type { InstallChoices, PatchChoice } from "@swapui/api/install-files";
import { installFiles } from "@swapui/api/t3-frontend";
import type { InstallFiles } from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@swapui/ui/components/field";
import { Input } from "@swapui/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@swapui/ui/components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@swapui/ui/components/select";
import type { ReactNode } from "react";

export const CHANGE_INSTALL_ID = "change-install";
const MAX_LEFT_OUT = 3;
const NO_FOLDER = "";

const nameOf = (path: string) => path.split("/").at(-1) ?? path;

const Path = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-xs break-words">{children}</code>
);

const PatchName = ({ choice }: { choice: PatchChoice }) => {
  if (choice.kind === "versions") {
    return (
      <>
        <Path>{choice.patches[0]}</Path>, then the patch named after each new T3
        Code release
      </>
    );
  }
  return choice.kind === "all" ? (
    <>
      All {choice.patches.length} patches in <Path>{choice.path}</Path>, in name
      order
    </>
  ) : (
    <Path>{choice.path}</Path>
  );
};

const Row = ({ term, children }: { term: string; children: ReactNode }) => (
  <>
    <dt className="text-muted-foreground max-sm:not-first:pt-2">{term}</dt>
    <dd className="min-w-0">{children}</dd>
  </>
);

const LeftOut = ({ paths }: { paths: string[] }) => (
  <Row term="Not installed">
    {paths.slice(0, MAX_LEFT_OUT).map((path, index) => (
      <span key={path}>
        {index > 0 ? ", " : null}
        <Path>{path}</Path>
      </span>
    ))}
    {paths.length > MAX_LEFT_OUT
      ? ` and ${paths.length - MAX_LEFT_OUT} more`
      : null}
    <span className="text-muted-foreground block">
      To install these too, put their changes in your patch.
    </span>
  </Row>
);

// What swapUI found, above the listing's details: nothing to type unless it's wrong.
export const InstallSummary = ({
  choices,
  install,
  onChange,
}: {
  choices: InstallChoices;
  install: InstallFiles;
  onChange: () => void;
}) => {
  const patch = choices.patches.find(
    (choice) => choice.path === install.patches
  );
  const asFound = JSON.stringify(install) === JSON.stringify(choices.install);
  return (
    <section
      aria-labelledby="install-title"
      className="bg-card flex flex-col gap-3 rounded-2xl p-4 text-sm/relaxed"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 id="install-title" className="font-medium">
          What gets installed
        </h3>
        <Button
          shape="pill"
          size="sm"
          type="button"
          variant="secondary"
          id={CHANGE_INSTALL_ID}
          aria-label="Change what gets installed"
          onClick={onChange}
        >
          Change
        </Button>
      </div>
      <dl className="grid gap-x-4 gap-y-1.5 max-sm:gap-y-0 sm:grid-cols-[max-content_1fr]">
        <Row term="Patch">
          {patch ? (
            <PatchName choice={patch} />
          ) : (
            <Path>{install.patches}</Path>
          )}
        </Row>
        {install.copy.map(({ from, to }) => {
          const count = choices.folders.find(({ path }) => path === from);
          return (
            <Row key={to} term="New files">
              {count ? `${count.files} files from ` : "Everything in "}
              <Path>{from}</Path>, copied to <Path>{to}</Path>
            </Row>
          );
        })}
        {asFound && choices.leftOut.length > 0 ? (
          <LeftOut paths={choices.leftOut} />
        ) : null}
      </dl>
    </section>
  );
};

// form is what the server says about the choice as a whole.
export interface InstallErrors {
  patch?: string;
  to?: string;
  form?: string;
}

export interface InstallDraft {
  patch: string | null;
  copy: { from: string; to: string }[];
}

export const draftOf = (install: InstallFiles | null): InstallDraft => ({
  patch: install?.patches ?? null,
  copy: install?.copy.length ? install.copy : [{ from: NO_FOLDER, to: "" }],
});

// The files the draft stands for, or what's missing from it, by field.
export const installFrom = (draft: InstallDraft) => {
  if (!draft.patch) {
    return { errors: { patch: "Choose a patch." } satisfies InstallErrors };
  }
  const parsed = installFiles.safeParse({
    patches: draft.patch,
    copy: draft.copy.filter(({ from }) => from !== NO_FOLDER),
  });
  return parsed.success
    ? { install: parsed.data }
    : {
        errors: {
          to: "Enter a folder inside apps/web.",
        } satisfies InstallErrors,
      };
};

const CopyFields = ({
  index,
  copy,
  folders,
  error,
  onChange,
}: {
  index: number;
  copy: InstallDraft["copy"][number];
  folders: InstallChoices["folders"];
  error?: string;
  onChange: (copy: InstallDraft["copy"][number]) => void;
}) => {
  const id = `copy-${index}`;
  const paths = [...new Set([copy.from, ...folders.map(({ path }) => path)])];
  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-from`}>
          Folder with your new files
        </FieldLabel>
        <Select
          value={copy.from}
          onValueChange={(from) =>
            onChange({
              from: String(from),
              to: from ? `apps/web/src/components/${nameOf(String(from))}` : "",
            })
          }
        >
          <SelectTrigger id={`${id}-from`} className="w-full">
            <SelectValue>
              {copy.from || "None, the patch has everything"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_FOLDER}>
              None, the patch has everything
            </SelectItem>
            {paths
              .filter((path) => path !== NO_FOLDER)
              .map((path) => (
                <SelectItem key={path} value={path}>
                  {path}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </Field>
      {copy.from === NO_FOLDER ? null : (
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor={`${id}-to`}>Where it goes in T3 Code</FieldLabel>
          <Input
            id={`${id}-to`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={copy.to}
            onChange={(event) =>
              onChange({ from: copy.from, to: event.target.value })
            }
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
          />
          <FieldDescription id={`${id}-hint`}>
            The files in {copy.from} go straight into this folder.
          </FieldDescription>
          {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
        </Field>
      )}
    </>
  );
};

// Every patch and folder swapUI found, to choose from instead of typing paths. The folders only show
// for the patch swapUI has read: another one is read first, to find the folders it needs.
export const InstallChooser = ({
  choices,
  draft,
  errors,
  onChange,
}: {
  choices: InstallChoices;
  draft: InstallDraft;
  errors?: InstallErrors;
  onChange: (draft: InstallDraft) => void;
}) => (
  <FieldGroup>
    {errors?.form ? <FieldError>{errors.form}</FieldError> : null}
    <FieldSet aria-describedby={errors?.patch ? "patch-error" : undefined}>
      <FieldLegend variant="label">Patch</FieldLegend>
      <RadioGroup
        aria-label="Patch"
        value={draft.patch ?? ""}
        onValueChange={(patch) => onChange({ ...draft, patch: String(patch) })}
      >
        {choices.patches.map((choice, index) => (
          <Field key={choice.path} orientation="horizontal">
            <RadioGroupItem id={`patch-${index}`} value={choice.path} />
            <FieldLabel htmlFor={`patch-${index}`} className="min-w-0">
              <span className="min-w-0">
                <PatchName choice={choice} />
              </span>
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
      {errors?.patch ? (
        <FieldError id="patch-error">{errors.patch}</FieldError>
      ) : null}
    </FieldSet>
    {draft.patch !== null && draft.patch === choices.install?.patches
      ? draft.copy.map((copy, index) => (
          <CopyFields
            // Rows never move: a copy is changed in place.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            index={index}
            copy={copy}
            folders={choices.folders}
            error={errors?.to}
            onChange={(next) =>
              onChange({
                ...draft,
                copy: draft.copy.map((entry, at) =>
                  at === index ? next : entry
                ),
              })
            }
          />
        ))
      : null}
  </FieldGroup>
);
