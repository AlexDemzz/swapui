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
  authorUrl,
  formatDay,
  installCommand,
  numberFormat,
  releaseSummary,
} from "@/lib/frontends";
import type { Frontend, ReleaseStatus } from "@/lib/frontends";
import { isMixable } from "@/lib/mix";
import {
  installedCodeUrl,
  overallLabel,
  overallStatus,
  securityChecks,
} from "@/lib/security";

import { DetailPage, DetailPageBody, DetailPageMedia } from "./detail-page";
import { AuthorAvatar, CommitDate, FrontendCover } from "./frontend-card";
import { GithubLogo } from "./github-logo";
import { OwnerEdit } from "./manage-listing";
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
    <OwnerEdit item={item} />
  </div>
);

export const QuietIcon = ({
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
        <CodeBlockContent>{command}</CodeBlockContent>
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
        className="hover:bg-muted active:bg-muted focus-visible:ring-ring -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 outline-none focus-visible:ring-2"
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
          className="hover:bg-muted active:bg-muted focus-visible:ring-ring -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 ps-4 outline-none focus-visible:ring-2"
        >
          {check.name}
          <CheckBadge status={check.status} />
        </Link>
      ))}
    </>
  );
};

const Row = ({
  term,
  className = "text-end",
  children,
}: {
  term: string;
  className?: string;
  children: ReactNode;
}) => (
  <div className="flex items-baseline justify-between gap-3 py-2">
    <dt className="text-muted-foreground shrink-0 whitespace-nowrap">{term}</dt>
    <dd className={`min-w-0 tabular-nums ${className}`}>{children}</dd>
  </div>
);

// Breaks between the version and the rest first, and inside one only when it's wider than the row.
const ReleaseValue = ({ status }: { status: ReleaseStatus }) => {
  const { fact, rest } = releaseSummary(status);
  return (
    <>
      {fact ? <span>{fact}</span> : null}
      {rest ? (
        <span className="text-muted-foreground">
          {fact ? `· ${rest}` : rest}
        </span>
      ) : null}
    </>
  );
};

const Facts = ({ item }: { item: Frontend }) => (
  <dl className="flex flex-col text-sm">
    <Trust item={item} />
    <Row term="Installs">{numberFormat.format(item.installs)}</Row>
    {item.release ? (
      <Row
        term="T3 Code"
        className="flex flex-wrap justify-end gap-x-1.5 text-end"
      >
        <ReleaseValue status={item.release} />
      </Row>
    ) : null}
    <Row term="Added">{formatDay(item.addedAt)}</Row>
    {item.sourceCommittedAt ? (
      <Row term="Last update">
        <CommitDate date={item.sourceCommittedAt} />
      </Row>
    ) : null}
  </dl>
);

export const FrontendPage = ({ item }: { item: Frontend }) => (
  <DetailPage>
    <DetailPageMedia>
      <Crumbs item={item} />
      <div
        data-vt-cover=""
        style={{ "--vt-name": `cover-${item.slug}` } as CSSProperties}
        className="card-panel [--panel-radius:var(--radius-2xl)]"
      >
        <FrontendCover item={item} eager />
      </div>
    </DetailPageMedia>
    <DetailPageBody>
      <Identity item={item} />
      <Install item={item} />
      <Facts item={item} />
    </DetailPageBody>
  </DetailPage>
);
