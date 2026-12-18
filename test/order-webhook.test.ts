import { beforeEach, describe, expect, it, vi } from "vitest";

const webhook = vi.hoisted(() => ({ payload: {} as Record<string, unknown>, admin: {} as unknown }));
const customers = vi.hoisted(() => ({ loadCustomer: vi.fn(), rememberAnswer: vi.fn() }));
const revocations = vi.hoisted(() => ({ recordRevocation: vi.fn() }));

vi.mock("../app/db.server", () => ({ default: {} }));
vi.mock("../app/shopify.server", () => ({
  authenticate: { webhook: async () => ({ shop: "a.myshopify.com", admin: webhook.admin, payload: webhook.payload }) },
}));
vi.mock("../app/irios/customers.server", () => customers);
vi.mock("../app/irios/revocations.server", () => ({ ...revocations, prismaRevocations: () => ({}) }));
vi.mock("../app/irios/store.server", () => ({ loadStorefront: async () => null }));

const { action } = await import("../app/routes/webhooks.orders.create");

const SHOP = "a.myshopify.com";
const UIDS = [
  { namespace: "CRM", uid: "7" },
  { namespace: "EMAIL_SHA_256", uid: "e".repeat(64) },
];
const order = (consent: boolean) => ({
  id: 1001,
  created_at: "2026-12-18T09:00:00Z",
  customer: { id: 7 },
  note_attributes: consent ? [{ name: "_irios_consent", value: "1" }] : [],
  line_items: [],
});
const run = async (payload: Record<string, unknown>, admin: unknown = {}) => {
  webhook.payload = payload;
  webhook.admin = admin;
  return action({ request: new Request("https://app.example/webhooks/orders/create", { method: "POST" }) } as never);
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("orders/create", () => {
  it("stores the order's answer as the customer's latest", async () => {
    customers.rememberAnswer.mockResolvedValue(null);
    await run(order(true));
    expect(customers.rememberAnswer).toHaveBeenCalledWith({}, SHOP, "7", true, new Date("2026-12-18T09:00:00Z"));
    expect(revocations.recordRevocation).not.toHaveBeenCalled();
  });

  it("asks to erase a customer who buys without consent after a yes (RET-3), with their hashed identifiers", async () => {
    customers.rememberAnswer.mockResolvedValue(true);
    customers.loadCustomer.mockResolvedValue({ id: "7", uids: UIDS, answer: false });
    await run(order(false));
    expect(customers.rememberAnswer).toHaveBeenCalledWith({}, SHOP, "7", false, new Date("2026-12-18T09:00:00Z"));
    expect(revocations.recordRevocation).toHaveBeenCalledWith({}, SHOP, { id: "7", uids: UIDS, previousAnswer: true }, null);
  });

  it("without the Admin API, the withdrawal carries the customer ID only", async () => {
    customers.rememberAnswer.mockResolvedValue(true);
    await run(order(false), null);
    expect(customers.loadCustomer).not.toHaveBeenCalled();
    expect(revocations.recordRevocation).toHaveBeenCalledWith(
      {},
      SHOP,
      { id: "7", uids: [{ namespace: "CRM", uid: "7" }], previousAnswer: true },
      null,
    );
  });

  it("records no withdrawal for a customer who had not said yes, nor when an older order arrives late", async () => {
    customers.rememberAnswer.mockResolvedValue(null); // never answered
    await run(order(false));
    customers.rememberAnswer.mockResolvedValue(undefined); // their answer is already no, or a newer one is stored
    await run(order(false));
    expect(revocations.recordRevocation).not.toHaveBeenCalled();
  });

  it("an anonymous order records nothing about a customer", async () => {
    await run({ ...order(false), customer: null });
    expect(customers.rememberAnswer).not.toHaveBeenCalled();
    expect(revocations.recordRevocation).not.toHaveBeenCalled();
  });
});
