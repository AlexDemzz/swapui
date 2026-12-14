import { SITE_REPO_URL } from "@swapui/api/site-repo";
import { Link } from "@tanstack/react-router";

const linkClass =
  "hover:text-foreground rounded-sm transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const SiteFooter = () => (
  // On the build page the dock covers the bottom of the screen on phones; the footer clears it.
  <footer className="border-border/60 text-muted-foreground max-lg:in-[:has(.build-dock)]:pb-build-dock border-t text-xs">
    <div className="max-w-page mx-auto flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-6 sm:px-5">
      <p>Unofficial, not affiliated with T3 Tools.</p>
      <nav aria-label="Site">
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          <li>
            <Link to="/about" className={linkClass}>
              About
            </Link>
          </li>
          <li>
            <Link to="/contact" className={linkClass}>
              Contact
            </Link>
          </li>
          <li>
            <Link to="/privacy" className={linkClass}>
              Privacy
            </Link>
          </li>
          <li>
            <Link to="/terms" className={linkClass}>
              Terms
            </Link>
          </li>
          <li>
            <a href="/llms.txt" className={linkClass}>
              llms.txt
            </a>
          </li>
          <li>
            <a
              href={SITE_REPO_URL}
              rel="noopener noreferrer"
              target="_blank"
              className={linkClass}
            >
              GitHub
            </a>
          </li>
        </ul>
      </nav>
    </div>
  </footer>
);
