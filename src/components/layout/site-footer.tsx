import Link from "next/link";
import { BrandLockup } from "@/components/layout/BrandLockup";
import { Container } from "@/components/ui/container";
import { FOOTER, SITE } from "@/lib/content/site-config";
import { safeHref } from "@/lib/content/placeholders";

type NavLink = { href: string; label: string };

export function SiteFooter({ navLinks }: { navLinks?: readonly NavLink[] } = {}) {
  return (
    <footer className="site-footer relative z-20 mt-auto border-t border-border bg-transparent">
      <Container>
        <div className="site-footer__grid grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <BrandLockup size="lg" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-content-muted">
              {FOOTER.tagline}
            </p>
            <div className="mt-6 h-px w-16 bg-brand" aria-hidden="true" />
          </div>

          {FOOTER.columns.map((column) => {
            const items = column.title === "Explore" && navLinks
              ? navLinks.map((link) => ({ label: link.label, value: link.href }))
              : column.items;
            return (
            <div key={column.title} className="lg:col-span-2 lg:col-start-auto">
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-content">
                {column.title}
              </h2>
              <ul className="mt-5 space-y-3">
                {items.map((item) => {
                  const internal = item.value.startsWith("/");
                  const href = internal ? item.value : safeHref(item.value);
                  return (
                    <li key={item.label}>
                      {href && !internal ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-content-muted hover:text-content"
                        >
                          {item.label}
                        </a>
                      ) : href ? (
                        <Link
                          href={href}
                          className="text-sm text-content-muted hover:text-content"
                        >
                          {item.label}
                        </Link>
                      ) : (
                        <span
                          className="text-sm text-content-muted"
                          aria-label={`${item.label}: ${SITE.comingSoon}`}
                        >
                          {item.label} · {SITE.comingSoon}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            );
          })}
        </div>

        <div className="site-footer__legal border-t border-border py-7">
          <p className="text-xs text-content-muted">
            © {new Date().getFullYear()} {SITE.name} · Powered by{" "}
            <span className="underline underline-offset-4">GAFY</span>
          </p>
        </div>
      </Container>
    </footer>
  );
}
