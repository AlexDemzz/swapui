import { Add01Icon, Link01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@swapui/ui/components/breadcrumb";
import { Button } from "@swapui/ui/components/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "@swapui/ui/components/code-block";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@swapui/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";

import { pickForBuild } from "@/lib/build";
import { stepOf } from "@/lib/build-steps";
import { copyText } from "@/lib/clipboard";
import { markCoverTransition } from "@/lib/cover-transition";
import {
  builtFor,
  authorUrl,
  formatDay,
  installCommand,
  numberFormat,
} from "@/lib/frontends";
import type { Frontend } from "@/lib/frontends";
import { isMixable } from "@/lib/mix";
import {
  installedCodeUrl,
  overallLabel,
  overallStatus,
  securityChecks,
} from "@/lib/security";

import { AuthorAvatar, FrontendCover } from "./frontend-card";
import { GithubLogo } from "./github-logo";
import { CheckBadge } from "./security-checks";

const Crumbs = ({ item }: { item: Frontend }) => (
  <Breadcrumb>
    <BreadcrumbList>
      <BreadcrumbItem>
        <BreadcrumbLink
          render={
            <Link
              to="/"
              viewTransition
              onClick={() => markCoverTransition(item.slug)}
            />
          }
        >
          Explore
        </BreadcrumbLink>
      </BreadcrumbItem>
      <BreadcrumbSeparator />
      <BreadcrumbItem>
        <BreadcrumbPage>{item.title}</BreadcrumbPage>
      </BreadcrumbItem>
    </BreadcrumbList>
  </Breadcrumb>
);

const Identity = ({ item }: { item: Frontend }) => (
  <div className="flex flex-col gap-2">
    <h1 className="text-2xl font-medium tracking-tight text-balance">
      {item.title}
    </h1>
    <a
      href={authorUrl(item)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-2 text-sm transition-colors"
    >
      <AuthorAvatar item={item} size="sm" />@{item.authorHandle}
    </a>
    <p className="text-muted-foreground pt-1 text-sm/relaxed text-pretty">
      {item.description}
    </p>
  </div>
);

const QuietIcon = ({
  label,
  children,
  href,
  onClick,
}: {
  label: string;
  children: ReactNode;
  href?: string;
  onClick?: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          shape="pill"
          variant="nav"
          size="icon-xl"
          aria-label={label}
          onClick={onClick}
          render={
            href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
              />
            ) : undefined
          }
        />
      }
    >
      {children}
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

// The command is the one filled surface; everything else in this group steps back.
const Install = ({ item }: { item: Frontend }) => {
  const command = installCommand(item.slug);
  const slugAt = command.lastIndexOf(" ") + 1;
  const codeUrl = installedCodeUrl(item) ?? item.sourceUrl;
  return (
    <div className="flex flex-col gap-2">
      <CodeBlock>
        <CodeBlockActions persistent>
          <CodeBlockCopyButton
            value={command}
            size="icon-sm"
            className="relative after:absolute after:-inset-2"
          />
        </CodeBlockActions>
        {/* On a phone the command wraps before the slug, never inside it. */}
        <CodeBlockContent wrap>
          <span>
            {command.slice(0, slugAt)}
            <span className="whitespace-nowrap">{command.slice(slugAt)}</span>
          </span>
        </CodeBlockContent>
      </CodeBlock>
      <div className="flex items-center gap-1">
        {isMixable(item) ? (
          <Button
            size="lg"
            shape="pill"
            variant="nav"
            className="-ms-2.5"
            render={
              <Link
                to="/build"
                search={{ step: stepOf(item) }}
                onClick={() => pickForBuild(item)}
              />
            }
          >
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Open in Build
          </Button>
        ) : null}
        <div className="ms-auto -me-3 flex items-center">
          <QuietIcon
            label="Copy link"
            onClick={() => copyText(window.location.href, "Link copied")}
          >
            <HugeiconsIcon icon={Link01Icon} strokeWidth={2} />
          </QuietIcon>
          {codeUrl ? (
            <QuietIcon label="Open in GitHub" href={codeUrl}>
              <GithubLogo />
            </QuietIcon>
          ) : null}
        </div>
      </div>
    </div>
  );
};

// One summary row while every check passes; a check that doesn't pass gets its own row.
const Trust = ({ item }: { item: Frontend }) => {
  const checks = securityChecks(item);
  const overall = overallStatus(checks);
  const passed = checks.filter((check) => check.status === "pass").length;
  const flagged = checks.filter((check) => check.status !== "pass");
  return (
    <>
      <Link
        to="/security/$slug"
        params={{ slug: item.slug }}
        className="hover:bg-muted/60 active:bg-muted/60 focus-visible:ring-ring -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 outline-none focus-visible:ring-2"
      >
        <span className="text-muted-foreground">Security</span>
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs tabular-nums">
            {passed} of {checks.length}
          </span>
          <CheckBadge status={overall} label={overallLabel[overall]} />
        </span>
      </Link>
      {flagged.map((check) => (
        <Link
          key={check.id}
          to="/security/$slug"
          params={{ slug: item.slug }}
          hash={check.id}
          className="hover:bg-muted/60 active:bg-muted/60 focus-visible:ring-ring -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 ps-4 outline-none focus-visible:ring-2"
        >
          {check.name}
          <CheckBadge status={check.status} />
        </Link>
      ))}
    </>
  );
};

const Row = ({ term, children }: { term: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 py-2">
    <dt className="text-muted-foreground">{term}</dt>
    <dd className="text-end tabular-nums">{children}</dd>
  </div>
);

const Facts = ({ item }: { item: Frontend }) => (
  <dl className="flex flex-col text-sm">
    <Trust item={item} />
    <Row term="Installs">{numberFormat.format(item.installs)}</Row>
    <Row term="Built for">{builtFor(item) ?? "Unknown"}</Row>
    <Row term="Added">{formatDay(item.addedAt)}</Row>
  </dl>
);

export const FrontendPage = ({ item }: { item: Frontend }) => (
  <main className="max-w-page mx-auto grid w-full flex-1 gap-8 px-4 pt-6 pb-28 sm:px-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
    <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-22 lg:self-start">
      <Crumbs item={item} />
      <div
        data-vt-cover=""
        style={{ "--vt-name": `cover-${item.slug}` } as CSSProperties}
        className="overflow-hidden rounded-3xl"
      >
        <FrontendCover item={item} eager />
      </div>
    </div>
    <div className="flex flex-col gap-8 lg:pt-11">
      <Identity item={item} />
      <Install item={item} />
      <Facts item={item} />
    </div>
  </main>
);
