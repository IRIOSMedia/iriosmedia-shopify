import { beforeEach, describe, expect, it, vi } from "vitest";

const proxy = vi.hoisted(() => ({ request: null as unknown }));
const customers = vi.hoisted(() => ({
  loadCustomer: vi.fn(),
  rememberAnswer: vi.fn(),
}));
const revocations = vi.hoisted(() => ({ recordRevocation: vi.fn() }));

vi.mock("../app/db.server", () => ({ default: {} }));
vi.mock("../app/shopify.server", () => ({ authenticate: {} }));
vi.mock("../app/irios/customers.server", () => customers);
vi.mock("../app/irios/revocations.server", () => ({ ...revocations, prismaRevocations: () => ({}) }));
vi.mock("../app/irios/proxy.server", async () => {
  const actual = await vi.importActual<typeof import("../app/irios/proxy.server")>("../app/irios/proxy.server");
  return { ...actual, proxyRequest: async () => proxy.request, signingSecret: () => "secret" };
});

const { action: context } = await import("../app/routes/proxy.context");
const { action: revoke } = await import("../app/routes/proxy.revocations");
const { signBrowser } = await import("../app/irios/identity");

const SHOP = "a.myshopify.com";
const BROWSER = "fc:0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const BROWSER_ID = "0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const UIDS = [{ namespace: "CRM", uid: "7" }];
const run = async (action: typeof context, body: Record<string, unknown>, customerId: string | null = null) => {
  proxy.request = { shop: SHOP, admin: {}, customerId, config: {}, body };
  const response = await action({ request: new Request("https://app.example/proxy") } as never);
  return { status: response.status, body: await response.json(), cache: response.headers.get("Cache-Control") };
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /apps/irios/context", () => {
  it("gives a logged-in customer with consent their uids, and stores the answer when it changes", async () => {
    customers.loadCustomer.mockResolvedValue({ id: "7", uids: UIDS, answer: null });
    const result = await run(context, { consent: true }, "7");
    expect(result.body).toEqual({ uids: UIDS });
    expect(result.cache).toContain("no-store");
    expect(customers.rememberAnswer).toHaveBeenCalledWith({}, SHOP, "7", true);
  });

  it("asks to erase a customer who says no after a yes, and gives no uids", async () => {
    customers.loadCustomer.mockResolvedValue({ id: "7", uids: UIDS, answer: true });
    const result = await run(context, { consent: false }, "7");
    expect(result.body).toEqual({ uids: [] });
    expect(revocations.recordRevocation).toHaveBeenCalledWith({}, SHOP, { id: "7", uids: UIDS, previousAnswer: true }, null);
  });

  it("does not store an answer that did not change", async () => {
    customers.loadCustomer.mockResolvedValue({ id: "7", uids: UIDS, answer: false });
    await run(context, { consent: false }, "7");
    expect(customers.rememberAnswer).not.toHaveBeenCalled();
    expect(revocations.recordRevocation).not.toHaveBeenCalled();
  });

  it("signs the browser id only with consent", async () => {
    expect((await run(context, { consent: true, browserId: BROWSER })).body).toEqual({
      uids: [],
      browserSignature: signBrowser("secret", SHOP, BROWSER_ID),
    });
    expect((await run(context, { consent: false, browserId: BROWSER })).body).toEqual({ uids: [] });
    expect((await run(context, { consent: true, browserId: "forged" })).body).toEqual({ uids: [] });
  });

  it("answers nothing where IRIOS Media is not configured", async () => {
    proxy.request = null;
    const response = await context({ request: new Request("https://app.example/proxy") } as never);
    expect(await response.json()).toEqual({ uids: [] });
  });
});

describe("POST /apps/irios/revocations", () => {
  it("records the browser with a valid signature", async () => {
    revocations.recordRevocation.mockResolvedValue(true);
    const result = await run(revoke, { browserId: BROWSER, signature: signBrowser("secret", SHOP, BROWSER_ID) });
    expect(result.body).toEqual({ recorded: true });
    expect(revocations.recordRevocation).toHaveBeenCalledWith({}, SHOP, null, BROWSER_ID);
  });

  it("refuses a browser without a valid signature", async () => {
    const result = await run(revoke, { browserId: BROWSER, signature: "forged" });
    expect(result).toMatchObject({ status: 403, body: { recorded: false } });
    expect(revocations.recordRevocation).not.toHaveBeenCalled();
  });

  it("records a logged-in customer and makes no their last answer", async () => {
    customers.loadCustomer.mockResolvedValue({ id: "7", uids: UIDS, answer: true });
    revocations.recordRevocation.mockResolvedValue(true);
    await run(revoke, { browserId: null }, "7");
    expect(customers.rememberAnswer).toHaveBeenCalledWith({}, SHOP, "7", false);
    expect(revocations.recordRevocation).toHaveBeenCalledWith({}, SHOP, { id: "7", uids: UIDS, previousAnswer: true }, null);
  });
});

describe("GET /apps/irios/irios-sw.js", async () => {
  const { loader: serviceWorker } = await import("../app/routes/proxy.irios-sw[.]js");
  const PUSH = { adUnit: 11, auth: "z", trigger: "after_pages", afterPages: 2, repeatDays: 30 };
  const shopName = (name: string) => ({
    graphql: async () => ({ json: async () => ({ data: { shop: { name } } }) }),
  });
  const get = async () => {
    const response = await serviceWorker({ request: new Request("https://app.example/proxy/irios-sw.js") } as never);
    return { status: response.status, body: await response.text(), headers: response.headers };
  };

  it("serves the IRIOS service worker as JavaScript, with the store's name for notifications without a title", async () => {
    proxy.request = { shop: SHOP, admin: shopName("Hockey <Shop>"), customerId: null, config: { push: PUSH }, body: {} };
    const result = await get();
    expect(result.status).toBe(200);
    expect(result.headers.get("Content-Type")).toBe("application/javascript; charset=utf-8");
    expect(result.headers.get("Cache-Control")).toBe("no-cache, max-age=0");
    expect(result.body.startsWith('self.IRIOS_DEFAULTS = {"title":"Hockey \\u003cShop\\u003e"};\n')).toBe(true);
    expect(result.body).toContain("self.addEventListener( 'push'");
    expect(result.body).toContain("showNotification");
  });

  it("404 without push notifications, or when the app is not configured in the shop", async () => {
    proxy.request = { shop: SHOP, admin: shopName("Shop"), customerId: null, config: { push: null }, body: {} };
    expect((await get()).status).toBe(404);
    proxy.request = null;
    expect((await get()).status).toBe(404);
  });
});
