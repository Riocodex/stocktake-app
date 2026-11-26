"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { cn } from "@/components/ui";
import { Logo } from "@/components/brand/marks";
import { logoutAction } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/auth";
import { ROLE_LABELS, ROLES } from "@/lib/constants";

type NavGroup = "Operations" | "Menu & buying" | "Organisation";

const GROUPS: NavGroup[] = ["Operations", "Menu & buying", "Organisation"];

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  group: NavGroup;
  superOnly?: boolean;
};

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[18px] w-[18px] shrink-0"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const NAV: NavItem[] = [
  {
    href: "/app",
    label: "Overview",
    group: "Operations",
    icon: <Icon path="M4 13h6V4H4v9Zm10 7h6v-9h-6v9ZM4 20h6v-4H4v4Zm10-11h6V4h-6v5Z" />,
  },
  {
    href: "/app/stock-takes",
    label: "Stock takes",
    group: "Operations",
    icon: <Icon path="M9 5h6M9 5a2 2 0 0 0-2 2v0H5v14h14V7h-2a2 2 0 0 0-2-2M9 12h6M9 16h4" />,
  },
  {
    href: "/app/inventory",
    label: "Inventory",
    group: "Operations",
    icon: <Icon path="M3 7l9-4 9 4-9 4-9-4Zm0 5l9 4 9-4M3 17l9 4 9-4" />,
  },
  {
    href: "/app/sales",
    label: "Sales & POS",
    group: "Operations",
    icon: <Icon path="M4 7h16M4 12h10M4 17h7M16 14l4 3-4 3" />,
  },
  {
    href: "/app/inventory/wastage",
    label: "Wastage",
    group: "Operations",
    icon: <Icon path="M12 9v4M12 17h.01M10.3 3.3l-8 14A2 2 0 0 0 4 20h16a2 2 0 0 0 1.7-2.7l-8-14a2 2 0 0 0-3.4 0Z" />,
  },
  {
    href: "/app/inventory/transfers",
    label: "Transfers",
    group: "Operations",
    icon: <Icon path="M7 17l-5-5 5-5M17 7l5 5-5 5M3 12h18" />,
  },
  {
    href: "/app/inventory/history",
    label: "History",
    group: "Operations",
    icon: <Icon path="M12 8v5l3 2M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5" />,
  },
  {
    href: "/app/products",
    label: "Products & Dishes",
    group: "Menu & buying",
    icon: <Icon path="M4 6h16M4 12h10M4 18h14M18 10v8M15 14h6" />,
  },
  {
    href: "/app/purchasing",
    label: "Purchasing",
    group: "Menu & buying",
    icon: <Icon path="M6 6h15l-1.5 9h-12zM6 6l-2-3H2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />,
  },
  {
    href: "/app/outlets",
    label: "Outlets",
    group: "Organisation",
    icon: <Icon path="M4 10v10h16V10M2 10l3-6h14l3 6H2Zm8 10v-6h4v6" />,
    superOnly: true,
  },
  {
    href: "/app/team",
    label: "Team",
    group: "Organisation",
    icon: <Icon path="M16 20v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 9v-1a4 4 0 0 0-3-3.9M18 11a2.5 2.5 0 0 0 0-5" />,
    superOnly: true,
  },
];

function isActive(href: string, pathname: string) {
  if (href === "/app") return pathname === "/app";
  if (href === "/app/inventory") {
    return (
      pathname.startsWith("/app/inventory") &&
      !pathname.startsWith("/app/inventory/wastage") &&
      !pathname.startsWith("/app/inventory/transfers") &&
      !pathname.startsWith("/app/inventory/history")
    );
  }
  if (href === "/app/sales") {
    return pathname.startsWith("/app/sales");
  }
  return pathname.startsWith(href);
}

export function AppNav({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the mobile drawer whenever navigation happens.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isSuper = user.role === ROLES.SUPER_ADMIN;
  const items = NAV.filter((item) => !item.superOnly || isSuper);

  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");

  const navBody = (
    <>
      <nav className="flex-1 space-y-6">
        {GROUPS.map((group) => {
          const groupItems = items.filter((item) => item.group === group);
          if (groupItems.length === 0) return null;

          return (
            <div key={group}>
              <p className="mb-1.5 px-3 text-[11px] font-medium text-ink-muted/80">
                {group}
              </p>
              <ul className="space-y-0.5">
                {groupItems.map((item) => {
                  const active = isActive(item.href, pathname);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-200",
                          active
                            ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgb(26_25_21/0.06)] ring-1 ring-ink/[0.06]"
                            : "text-ink-soft hover:bg-ink/[0.04] hover:text-ink",
                        )}
                      >
                        <span
                          className={cn(
                            "transition-colors",
                            active
                              ? "text-clay"
                              : "text-ink-muted group-hover:text-ink-soft",
                          )}
                        >
                          {item.icon}
                        </span>
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="mt-8 border-t border-ink/[0.07] pt-4">
        <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">
              {user.name}
            </p>
            <p className="truncate text-xs text-ink-muted">
              {isSuper
                ? ROLE_LABELS[user.role]
                : (user.outletName ?? ROLE_LABELS[user.role])}
            </p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Sign out"
              aria-label="Sign out"
              className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-ink/[0.07] bg-white/85 px-4 py-3 backdrop-blur-md lg:hidden">
        <Link href="/app" aria-label="Overview">
          <Logo />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation"
          className="grid h-9 w-9 place-items-center rounded-lg border border-ink/10 text-ink transition-colors hover:bg-ink/5"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="h-5 w-5"
            aria-hidden="true"
          >
            {mobileOpen ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 8h16M4 16h16" />
            )}
          </svg>
        </button>
      </div>

      {mobileOpen ? (
        <div className="animate-page-in fixed inset-0 top-[61px] z-30 flex flex-col overflow-y-auto bg-cream px-4 py-6 lg:hidden">
          {navBody}
        </div>
      ) : null}

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-ink/[0.07] bg-cream px-3 py-5 lg:flex">
        <Link href="/app" className="mb-8 px-3" aria-label="Overview">
          <Logo />
        </Link>
        {navBody}
      </aside>
    </>
  );
}
