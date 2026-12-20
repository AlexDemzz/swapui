import {
  CommandLineIcon,
  FilterHorizontalIcon,
  Layers01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@swapui/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
import { InputGroup, InputGroupInput } from "@swapui/ui/components/input-group";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { buildActions } from "@/lib/build";
import { THEME_STEP, buildSteps, isSlotStep } from "@/lib/build-steps";
import type { BuildStep } from "@/lib/build-steps";
import type { Frontend } from "@/lib/frontends";
import { buildCommand } from "@/lib/mix";
import type { useCurrentBuild } from "@/lib/use-current-build";
import { useTRPC } from "@/utils/trpc";

import { CopyButton } from "./copy-button";
import { CoverFrame } from "./cover-frame";
import { EmptyIcon } from "./empty-icon";
import { AuthorLine } from "./frontend-card";

type CurrentBuild = ReturnType<typeof useCurrentBuild>;

const STOCK_COVER = "/generated/stock.png";
// Covers in the first row of the widest grid (xl:grid-cols-3) load eagerly.
const FIRST_ROW = 3;

// The Theme or the Layout a single-pick step holds.
const slotPick = (step: BuildStep, build: CurrentBuild) =>
  step.id === THEME_STEP ? build.base : build.layout;

const picksFor = (step: BuildStep, build: CurrentBuild): Frontend[] => {
  if (isSlotStep(step.id)) {
    const pick = slotPick(step, build);
    return pick ? [pick] : [];
  }
  return build.add.filter((item) => item.area === step.id);
};

const setSlot = (step: BuildStep, slug: string | null) =>
  step.id === THEME_STEP
    ? buildActions.setBase(slug)
    : buildActions.setLayout(slug);

const stepValue = (step: BuildStep, picks: Frontend[]) => {
  const [first] = picks;
  if (!first) {
    return step.id === THEME_STEP ? "Stock T3 Code" : "Stock";
  }
  return picks.length === 1 ? first.title : `${picks.length} picked`;
};

const StepBlock = ({
  step,
  build,
  active,
  onSelect,
}: {
  step: BuildStep;
  build: CurrentBuild;
  active: boolean;
  onSelect: () => void;
}) => {
  const picks = picksFor(step, build);
  return (
    <button
      type="button"
      // On phones the steps scroll sideways: keep the current one in view.
      ref={
        active
          ? (node) =>
              node?.scrollIntoView({ block: "nearest", inline: "nearest" })
          : undefined
      }
      aria-label={`${step.label}: ${stepValue(step, picks)}`}
      aria-current={active ? "step" : undefined}
      data-active={active || undefined}
      onClick={onSelect}
      className="hover:bg-muted data-[active]:bg-muted ease-out-strong flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-start transition duration-150 active:scale-98 max-lg:w-40 max-lg:shrink-0"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-muted-foreground text-xs">{step.label}</span>
        <span className="truncate text-sm font-medium">
          {stepValue(step, picks)}
        </span>
      </span>
    </button>
  );
};

// Stock T3 Code has nothing to install, so the command waits for a first pick.
const InstallCommand = ({ build }: { build: CurrentBuild }) => {
  const command = build.all.length > 0 ? buildCommand(build.all) : "";
  return (
    <div className="flex flex-col gap-2">
      <InputGroup shape="pill">
        <InputGroupInput
          readOnly
          aria-label="Install command"
          value={command}
          placeholder="Pick something to get the command"
          onFocus={(event) => event.currentTarget.select()}
        />
      </InputGroup>
      <CopyButton
        text={command}
        label="Copy command"
        icon={CommandLineIcon}
        shape="pill"
        disabled={command === ""}
      />
    </div>
  );
};

export const StepRail = ({
  steps,
  current,
  build,
  onSelect,
}: {
  steps: BuildStep[];
  current: BuildStep["id"];
  build: CurrentBuild;
  onSelect: (id: BuildStep["id"]) => void;
}) => {
  const blocks = steps.map((step) => (
    <StepBlock
      key={step.id}
      step={step}
      build={build}
      active={step.id === current}
      onSelect={() => onSelect(step.id)}
    />
  ));
  return (
    <>
      {/* The steps scroll under a fade; the command stays pinned at the bottom of the screen. The
          negative margin puts the step text, not its highlight, on the page gutter. */}
      <aside className="sticky top-[calc(var(--header-height)+1rem)] -ms-3 flex h-[calc(100dvh-var(--header-height)-1rem)] w-68 shrink-0 flex-col self-start max-lg:hidden">
        <nav
          aria-label="Build steps"
          className="scroll-fade-y flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain pb-4"
        >
          {blocks}
        </nav>
        <div className="pt-2 pb-6">
          <InstallCommand build={build} />
        </div>
      </aside>
      <aside className="bg-popover/90 build-dock fixed inset-x-0 bottom-0 z-20 flex flex-col gap-2 rounded-t-3xl backdrop-blur-xl lg:hidden">
        {/* The strip bleeds to the screen edges while its first and last steps rest on the gutter; the block padding leaves room for the active ring. */}
        <nav
          aria-label="Build steps"
          className="-mx-4 flex scroll-px-4 scrollbar-none gap-1.5 overflow-x-auto overscroll-x-contain px-4 py-1"
        >
          {blocks}
        </nav>
        <InstallCommand build={build} />
      </aside>
    </>
  );
};

const OptionCard = ({
  title,
  cover,
  selected,
  onToggle,
  note,
  byline,
  eager = false,
}: {
  title: string;
  cover: string | null;
  selected: boolean;
  onToggle: () => void;
  note?: ReactNode;
  byline?: ReactNode;
  eager?: boolean;
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onToggle}
    data-selected={selected || undefined}
    className="group/option card-shell ease-out-strong max-lg:scroll-mb-build-dock text-start transition duration-150 outline-none active:scale-99"
  >
    <span className="card-panel ring-offset-background group-focus-visible/option:ring-ring group-data-[selected]/option:ring-foreground/70 block ring-offset-2 group-focus-visible/option:ring-2 group-data-[selected]/option:ring-2">
      <CoverFrame
        state={cover ? "generated" : "pending"}
        src={cover}
        alt={`Preview of ${title}`}
        eager={eager}
      />
    </span>
    <span className="flex items-start gap-3 pt-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        {note}
        {byline}
      </span>
      <span
        aria-hidden="true"
        data-selected={selected || undefined}
        className="ring-foreground/20 data-[selected]:bg-primary data-[selected]:text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset data-[selected]:ring-0 [&_svg]:size-3.5"
      >
        {selected ? (
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} />
        ) : null}
      </span>
    </span>
  </button>
);

// The picked Layout's author says it takes this area over. Advisory: nothing here is blocked.
const ReplacedNote = ({
  step,
  build,
}: {
  step: BuildStep;
  build: CurrentBuild;
}) => {
  const { layout } = build;
  const replaced =
    !isSlotStep(step.id) && layout?.replaces?.some((area) => area === step.id);
  if (!(layout && replaced)) {
    return null;
  }
  return (
    <p className="text-muted-foreground text-sm text-pretty">
      {layout.title} replaces the {step.label.toLowerCase()}; picks here may
      only show in its stock mode.
    </p>
  );
};

const StepOptions = ({
  step,
  build,
}: {
  step: BuildStep;
  build: CurrentBuild;
}) => {
  const trpc = useTRPC();
  const slot = isSlotStep(step.id);
  const { data: available } = useQuery({
    ...trpc.frontend.available.queryOptions({
      step: step.id,
      picks: build.all.map((item) => item.slug),
    }),
    placeholderData: keepPreviousData,
  });
  const open = new Set(available);
  const isPicked = (item: Frontend) =>
    slot
      ? slotPick(step, build)?.slug === item.slug
      : build.add.some((entry) => entry.slug === item.slug);
  const shown = step.options.filter(
    (item) => isPicked(item) || open.has(item.slug)
  );
  if (!slot && step.options.length === 0) {
    return (
      <Empty className="min-h-[50vh]">
        <h2 className="sr-only">{step.label}</h2>
        <EmptyHeader>
          <EmptyIcon icon={Layers01Icon} />
          <EmptyTitle>Nothing in {step.label} yet</EmptyTitle>
          <EmptyDescription>Build one and it shows up here.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button shape="pill" render={<Link to="/submit" />}>
            Submit
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (!slot && shown.length === 0) {
    return available ? (
      <Empty className="min-h-[50vh]">
        <h2 className="sr-only">{step.label}</h2>
        <EmptyHeader>
          <EmptyIcon icon={FilterHorizontalIcon} />
          <EmptyTitle>Nothing fits your picks here</EmptyTitle>
          <EmptyDescription>
            Change your other picks to see more.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    ) : null;
  }
  return (
    <div className="flex flex-col gap-5">
      <h2 className="sr-only">{step.label}</h2>
      <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
        {slot ? (
          <OptionCard
            title="Stock T3 Code"
            cover={STOCK_COVER}
            selected={slotPick(step, build) === null}
            onToggle={() => setSlot(step, null)}
            eager
            note={
              <span className="text-muted-foreground text-sm">
                No {step.label.toLowerCase()}
              </span>
            }
          />
        ) : null}
        {shown.map((item, index) => {
          const selected = isPicked(item);
          return (
            <OptionCard
              key={item.slug}
              eager={index < FIRST_ROW}
              title={item.title}
              cover={item.coverUrl}
              selected={selected}
              byline={<AuthorLine item={item} />}
              note={
                <span className="text-muted-foreground truncate text-sm">
                  {item.description}
                </span>
              }
              onToggle={() =>
                slot
                  ? setSlot(step, selected ? null : item.slug)
                  : buildActions.toggle(item.slug)
              }
            />
          );
        })}
      </div>
    </div>
  );
};

export const PickStep = ({
  step,
  build,
}: {
  step: BuildStep;
  build: CurrentBuild;
}) => (
  <div className="flex flex-col gap-5">
    <ReplacedNote step={step} build={build} />
    <StepOptions step={step} build={build} />
  </div>
);

export const BuildStudio = ({
  build,
  step,
  onSelectStep,
}: {
  build: CurrentBuild;
  step?: string;
  onSelectStep: (id: BuildStep["id"]) => void;
}) => {
  const steps = buildSteps(build.items);
  const current = steps.find((entry) => entry.id === step) ?? steps[0];
  if (!current) {
    return null;
  }
  return (
    <main className="max-w-page pb-build-dock mx-auto flex w-full flex-1 gap-8 px-4 pt-4 sm:px-5 lg:pb-10">
      <StepRail
        steps={steps}
        current={current.id}
        build={build}
        onSelect={onSelectStep}
      />
      <section className="min-w-0 flex-1">
        <h1 className="sr-only">Build your T3 Code</h1>
        <PickStep step={current} build={build} />
      </section>
    </main>
  );
};
