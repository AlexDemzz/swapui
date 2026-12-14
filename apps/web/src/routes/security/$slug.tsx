import { Badge } from "@swapui/ui/components/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@swapui/ui/components/breadcrumb";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { CheckBadge, SectionLabel } from "@/components/security-checks";
import { SITE_NAME, formatDay } from "@/lib/frontends";
import { overallStatus, riskLabel, securityChecks } from "@/lib/security";
import { useTRPC } from "@/utils/trpc";

const MetaRow = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-muted-foreground font-mono text-xs uppercase">
      {label}
    </dt>
    <dd className="font-mono text-sm break-all">{children}</dd>
  </div>
);

const SecurityPage = () => {
  const { slug } = Route.useParams();
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const item = items.find((entry) => entry.slug === slug);

  if (!item) {
    return null;
  }

  const checks = securityChecks(item);
  const overall = overallStatus(checks);
  const touched = [
    "apps/web",
    item.scope === "web-and-repo" ? "repo files" : null,
    item.commitSha ? "pinned" : null,
  ].filter((tag) => tag !== null);

  return (
    <main className="max-w-page mx-auto grid w-full flex-1 content-start gap-x-12 gap-y-8 px-4 pt-10 pb-24 sm:px-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/" />}>Explore</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to="/" search={{ q: item.authorHandle }} />}
              >
                @{item.authorHandle}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to="/f/$slug" params={{ slug: item.slug }} />}
              >
                {item.title}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Security</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-medium tracking-tight text-balance">
            {item.title}
          </h1>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <CheckBadge status={overall} />
            <span>Checked automatically on {formatDay(item.addedAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={overall === "pass" ? "success" : "neutral"}>
            Risk level: {riskLabel[overall]}
          </Badge>
          {touched.map((tag) => (
            <Badge key={tag} variant="neutral">
              {tag}
            </Badge>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <section
          aria-labelledby="analysis"
          className="bg-card flex flex-col gap-5 rounded-2xl p-4 sm:p-5"
        >
          <SectionLabel id="analysis" level={2}>
            Full analysis
          </SectionLabel>
          <ul className="flex flex-col gap-5">
            {checks.map((check) => (
              <li
                key={check.id}
                id={check.id}
                className="flex scroll-mt-24 flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-medium">{check.name}</span>
                  <CheckBadge status={check.status} />
                </div>
                <p className="text-muted-foreground max-w-[68ch] text-sm/relaxed break-words">
                  {check.finding}
                </p>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-muted-foreground max-w-[68ch] text-xs/relaxed">
          These checks read the diff against T3 Code. They don&apos;t prove a
          frontend is safe: it still runs with your T3 Code permissions, so read
          the code before you install it.
        </p>
      </div>
      <aside
        aria-labelledby="audit-metadata"
        className="flex flex-col gap-5 lg:pt-5"
      >
        <SectionLabel id="audit-metadata" level={2}>
          Audit metadata
        </SectionLabel>
        <dl className="flex flex-col gap-4">
          <MetaRow label="Risk level">{riskLabel[overall]}</MetaRow>
          <MetaRow label="Checked by">{SITE_NAME}, automatically</MetaRow>
          {item.commitSha ? (
            <MetaRow label="Commit">{item.commitSha.slice(0, 10)}</MetaRow>
          ) : null}
          {item.builtFor ? (
            <MetaRow label="Built for">{item.builtFor}</MetaRow>
          ) : null}
          <MetaRow label="Listed">{formatDay(item.addedAt)}</MetaRow>
        </dl>
      </aside>
    </main>
  );
};

export const Route = createFileRoute("/security/$slug")({
  loader: async ({ context, params }) => {
    const items = await context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    );
    const item = items.find((entry) => entry.slug === params.slug);
    if (!item) {
      throw notFound();
    }
    return { title: item.title };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [{ title: `Security · ${loaderData.title} · ${SITE_NAME}` }]
      : [],
  }),
  component: SecurityPage,
});
