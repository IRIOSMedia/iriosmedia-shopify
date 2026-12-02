/**
 * The amounts of an order as IRIOS Media wants them (IMP-3 to IMP-6), from what Shopify stores: each line's price,
 * discounts and tax, and the shipping with its tax. Shopify keeps prices with tax or without it depending on the
 * store (taxesIncluded); both forms are given, as in the other integrations. Amounts in the shop's currency, two
 * decimals.
 */

export interface LineInput {
  quantity: number;
  /** Unit price before discounts, as Shopify keeps it (with tax if taxesIncluded). */
  unitPrice: number;
  /** All the discounts allocated to the line (with tax if taxesIncluded). */
  discount: number;
  /** The line's tax, after discounts. */
  tax: number;
}

export interface OrderInput {
  taxesIncluded: boolean;
  total: number;
  tax: number;
  lines: LineInput[];
  /** Shipping after its discounts, as Shopify keeps it. */
  shipping: number;
  shippingTax: number;
}

export interface LineAmounts {
  price: number;
  price_after_discounts: number;
  price_excl_tax: number;
  price_incl_tax: number;
  row_total_excl_tax: number;
  row_total_incl_tax: number;
  row_discount_excl_tax: number;
  row_tax: number;
}

export interface OrderAmounts {
  total: number;
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
  subtotal_excl_tax: number;
  subtotal_incl_tax: number;
  shipping_excl_tax: number;
  shipping_tax: number;
  discount_excl_tax: number;
}

export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * One line. The tax Shopify gives is the one paid, after discounts; its rate on what was paid is applied to the
 * prices before discounts and to the discount, so with and without tax are consistent.
 */
export function lineAmounts(line: LineInput, taxesIncluded: boolean): LineAmounts {
  const qty = Math.max(1, line.quantity);
  const row = line.unitPrice * qty;
  const paid = Math.max(0, row - line.discount); // with tax if taxesIncluded, else without
  const paidExcl = taxesIncluded ? paid - line.tax : paid;
  const rate = paidExcl > 0 ? line.tax / paidExcl : 0;
  const rowExcl = taxesIncluded ? row / (1 + rate) : row;
  const rowIncl = taxesIncluded ? row : row * (1 + rate);
  const discountExcl = taxesIncluded ? line.discount / (1 + rate) : line.discount;
  const paidIncl = paidExcl + line.tax;
  return {
    price: money(rowIncl / qty),
    price_after_discounts: money(paidIncl / qty),
    price_excl_tax: money(rowExcl / qty),
    price_incl_tax: money(rowIncl / qty),
    row_total_excl_tax: money(rowExcl),
    row_total_incl_tax: money(rowIncl),
    row_discount_excl_tax: money(discountExcl),
    row_tax: money(line.tax),
  };
}

/**
 * The order. subtotal_excl_tax − discount_excl_tax + shipping_excl_tax + tax = total always holds: the discount takes
 * what rounding leaves (cents).
 */
export function orderAmounts(order: OrderInput): { order: OrderAmounts; lines: LineAmounts[] } {
  const lines = order.lines.map((l) => lineAmounts(l, order.taxesIncluded));
  const subtotalExcl = money(lines.reduce((sum, l) => sum + l.row_total_excl_tax, 0));
  const subtotalIncl = money(lines.reduce((sum, l) => sum + l.row_total_incl_tax, 0));
  const shippingExcl = money(order.taxesIncluded ? order.shipping - order.shippingTax : order.shipping);
  const shippingIncl = money(shippingExcl + order.shippingTax);
  const total = money(order.total);
  const tax = money(order.tax);
  const discountExcl = money(Math.max(0, subtotalExcl + shippingExcl + tax - total));
  const discount = money(order.lines.reduce((sum, l) => sum + l.discount, 0));
  return {
    lines,
    order: {
      total,
      subtotal: subtotalExcl,
      tax,
      shipping: shippingIncl,
      discount,
      subtotal_excl_tax: subtotalExcl,
      subtotal_incl_tax: subtotalIncl,
      shipping_excl_tax: shippingExcl,
      shipping_tax: money(order.shippingTax),
      discount_excl_tax: discountExcl,
    },
  };
}
