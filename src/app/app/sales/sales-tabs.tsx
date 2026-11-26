import { ButtonLink } from "@/components/ui";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "simulate", label: "Simulator" },
  { id: "import", label: "Import Sales" },
  { id: "transactions", label: "Transactions" },
  { id: "mappings", label: "Product Mappings" },
  { id: "review", label: "Needs Review" },
] as const;

export type SalesTab = (typeof TABS)[number]["id"];

export function parseSalesTab(raw: string | undefined): SalesTab {
  if (raw === "history") return "transactions";
  if (TABS.some((t) => t.id === raw)) return raw as SalesTab;
  return "overview";
}

export function SalesTabs({
  tab,
  outletId,
}: {
  tab: SalesTab;
  outletId: string | null;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {TABS.map((t) => {
        const href = outletId
          ? `/app/sales?tab=${t.id}&outlet=${outletId}`
          : `/app/sales?tab=${t.id}`;
        return (
          <ButtonLink
            key={t.id}
            href={href}
            variant={tab === t.id ? "primary" : "secondary"}
            size="sm"
          >
            {t.label}
          </ButtonLink>
        );
      })}
    </div>
  );
}
