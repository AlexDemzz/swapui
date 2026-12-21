import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  MinusSignCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";

import { releaseVerdict } from "@/lib/frontends";
import type { Frontend, ReleaseStatus } from "@/lib/frontends";
import { securityChecks, statusLabel } from "@/lib/security";
import type { CheckStatus } from "@/lib/security";

const statusStyle = {
  pass: { icon: CheckmarkCircle02Icon, className: "text-success-foreground" },
  warn: { icon: Alert02Icon, className: "text-warning-foreground" },
  none: { icon: MinusSignCircleIcon, className: "text-muted-foreground" },
} as const;

export const CheckBadge = ({
  status,
  label = statusLabel[status],
}: {
  status: CheckStatus;
  label?: string;
}) => (
  <span
    className={`${statusStyle[status].className} flex shrink-0 items-center gap-1 text-xs font-medium`}
  >
    <HugeiconsIcon
      icon={statusStyle[status].icon}
      strokeWidth={2}
      className="size-3.5"
    />
    {label}
  </span>
);

const releaseCheck: Record<ReleaseStatus["state"], CheckStatus> = {
  works: "pass",
  unverified: "none",
  broken: "warn",
  nightly: "none",
};

// Wraps on a narrow row, in balanced lines, with the icon on the first one.
export const ReleaseBadge = ({ status }: { status: ReleaseStatus }) => {
  const style = statusStyle[releaseCheck[status.state]];
  return (
    <span
      className={`${style.className} flex min-w-0 items-start gap-1 text-xs font-medium`}
    >
      <HugeiconsIcon
        icon={style.icon}
        strokeWidth={2}
        className="mt-0.5 size-3.5 shrink-0"
      />
      <span className="text-balance">{releaseVerdict(status)}</span>
    </span>
  );
};

export const SectionLabel = ({
  id,
  level = 3,
  children,
}: {
  id?: string;
  level?: 2 | 3;
  children: string;
}) => {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <Heading id={id} className="text-sm font-medium">
      {children}
    </Heading>
  );
};

export const SecurityChecks = ({ item }: { item: Frontend }) => (
  <section aria-labelledby="security-checks" className="flex flex-col gap-2">
    <SectionLabel id="security-checks">Security checks</SectionLabel>
    <ul className="-mx-2 flex flex-col">
      {securityChecks(item).map((check) => (
        <li key={check.id}>
          <Link
            to="/security/$slug"
            params={{ slug: item.slug }}
            hash={check.id}
            className="hover:bg-muted focus-visible:ring-ring flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm outline-none focus-visible:ring-2"
          >
            {check.name}
            <CheckBadge status={check.status} />
          </Link>
        </li>
      ))}
    </ul>
  </section>
);
