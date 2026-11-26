import { buildPosCsvTemplate } from "@/lib/pos-csv";

export function GET() {
  const body = buildPosCsvTemplate();
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="larder-pos-sales-template.csv"',
    },
  });
}
