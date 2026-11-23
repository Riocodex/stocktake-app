/**
 * Product identity. Everything customer-facing reads its name and contact
 * details from here, so a rename is a one-file change.
 */
export const BRAND = {
  name: "Larder",
  tagline: "Stock control for restaurants",
  description:
    "Larder is stock control for restaurants and hospitality groups. Photo stock takes, recipe costing, purchasing, wastage and transfers across every outlet, in one place.",
  contactEmail: "hello@larder.app",
} as const;
