import Link from "next/link";

import { Logo } from "@/components/brand/marks";
import { ButtonLink } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col bg-cream px-6 py-8">
      <Link href="/" className="w-fit">
        <Logo />
      </Link>
      <div className="animate-rise m-auto max-w-md text-center">
        <p className="display-heading text-7xl text-ink/15 tabular-nums">404</p>
        <h1 className="display-heading mt-4 text-3xl text-ink">
          This page isn&rsquo;t on the shelf
        </h1>
        <p className="mt-3 text-sm text-ink-muted">
          The link may be old, or the record was removed.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/app">Go to dashboard</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            Home
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
