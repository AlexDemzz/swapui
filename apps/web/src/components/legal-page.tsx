import type { ReactNode } from "react";

export const CONTACT_URL = "https://x.com/alexandrejoly";

export const LegalPage = ({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) => (
  <main className="flex flex-1 justify-center px-6 py-12 sm:py-16">
    <article className="flex w-full max-w-xl flex-col gap-12">
      <header className="flex flex-col gap-1">
        <h1 className="font-medium text-balance">{title}</h1>
        <p className="text-muted-foreground text-sm">Last updated {updated}</p>
      </header>
      {children}
    </article>
  </main>
);

export const LegalSection = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="text-muted-foreground [&_a]:text-foreground [&_a]:decoration-foreground/30 [&_a]:hover:decoration-foreground flex flex-col gap-1.5 leading-relaxed text-pretty [&_a]:underline [&_a]:underline-offset-4 [&_a]:transition-colors [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
    <h2 className="text-foreground font-medium">{title}</h2>
    <div className="flex flex-col gap-4">{children}</div>
  </section>
);
