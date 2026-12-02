import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { loadCustomer, rememberAnswer, type CustomerIdentity } from "../irios/customers.server";
import { browserUid, verifyBrowser } from "../irios/identity";
import { answer, proxyRequest, signingSecret } from "../irios/proxy.server";
import { prismaRevocations, recordRevocation } from "../irios/revocations.server";

/**
 * POST /apps/irios/revocations {browserId, signature} → {recorded}
 *
 * The shopper withdrew consent. The storefront sends it before clearing the irs1P cookie, with the signature the app
 * gave that browser id while it had consent: without a valid signature the browser is not erased (anyone could send
 * any id). A logged-in customer is erased too, and "no" becomes their last answer. The sync service reads the
 * revocation from the app's feed and asks IRIOS Media to erase the data.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const proxy = await proxyRequest(request);
  if (!proxy) {
    return answer({ recorded: false });
  }
  try {
    const id = browserUid(proxy.body.browserId);
    const browserId = id && verifyBrowser(signingSecret(), proxy.shop, id, proxy.body.signature) ? id : null;

    let customer: CustomerIdentity | null = null;
    if (proxy.customerId) {
      customer = await loadCustomer(proxy.admin, db, proxy.shop, proxy.customerId);
      if (customer && customer.answer !== false) {
        await rememberAnswer(db, proxy.shop, customer.id, false);
      }
    }
    if (!browserId && !customer) {
      return answer({ recorded: false }, 403);
    }
    const recorded = await recordRevocation(
      prismaRevocations(db),
      proxy.shop,
      customer ? { id: customer.id, uids: customer.uids, previousAnswer: customer.answer } : null,
      browserId,
    );
    return answer({ recorded });
  } catch (error) {
    console.error(`IRIOS Media: the consent revocation could not be recorded: ${(error as Error).message}`);
    return answer({ recorded: false }, 500);
  }
};

export const loader = () => answer({ error: "Use POST" }, 405);
