import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  MinusSignCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";

import type { Frontend } from "@/lib/frontends";
import { securityChecks, statusLabel } from "@/lib/security";
import type { CheckStatus } from "@/lib/security";

const statusStyle = {
  pass: { icon: CheckmarkCircle02Icon, className: "text-success" },
  warn: { icon: Alert02Icon, className: "text-warning" },
  none: { icon: MinusSignCircleIcon, className: "text-muted-foreground" },
} as const;

export const CheckBadge = ({ status }: { status: CheckStatus }) => (
  <span
    className={`${statusStyle[status].className} flex shrink-0 items-center gap-1 text-xs font-medium`}
  >
    <HugeiconsIcon
      icon={statusStyle[status].icon}
      strokeWidth={2}
      className="size-3.5"
    />
    {statusLabel[status]}
  </span>
);

export const SectionLabel = ({
  id,
  children,
}: {
  id?: string;
  children: string;
}) => (
  <h3 id={id} className="text-sm font-medium">
    {children}
  </h3>
);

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
            className="hover:bg-muted/60 focus-visible:ring-ring flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm outline-none focus-visible:ring-2"
          >
            {check.name}
            <CheckBadge status={check.status} />
          </Link>
        </li>
      ))}
    </ul>
  </section>
);
