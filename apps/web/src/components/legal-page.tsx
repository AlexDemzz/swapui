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
  <main className="flex flex-1 justify-center px-4 pt-10 pb-24 sm:px-5">
    <article className="flex w-full max-w-[68ch] flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-medium tracking-tight text-balance">
          {title}
        </h1>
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
  <section className="flex flex-col gap-3 text-sm/relaxed text-pretty [&_a]:underline [&_a]:underline-offset-4 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
    <h2 className="text-base font-medium">{title}</h2>
    {children}
  </section>
);
