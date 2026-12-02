import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { loadCustomer, rememberAnswer } from "../irios/customers.server";
import { browserUid, signBrowser, type Uid } from "../irios/identity";
import { answer, proxyRequest, signingSecret } from "../irios/proxy.server";
import { prismaRevocations, recordRevocation } from "../irios/revocations.server";

/**
 * POST /apps/irios/context {consent, browserId} → {uids, browserSignature?}
 *
 * The storefront tells the app the shopper's answer (read in the browser) when there is something to do with it:
 * - a logged-in customer: their latest answer is stored (CON-1, in the app's CustomerConsent table); with a yes they get their hashed uids for events and
 *   ads; a no after a yes asks IRIOS Media to erase them (RET-2);
 * - a browser with consent: the signature of its IRIOS id, which it will need to withdraw consent later.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const proxy = await proxyRequest(request);
  if (!proxy) {
    return answer({ uids: [] });
  }
  const consent = proxy.body.consent === true;
  const result: { uids: Uid[]; browserSignature?: string } = { uids: [] };

  if (proxy.customerId) {
    try {
      const customer = await loadCustomer(proxy.admin, db, proxy.shop, proxy.customerId);
      if (customer) {
        if (customer.answer !== consent) {
          await rememberAnswer(db, proxy.shop, customer.id, consent);
          if (!consent && customer.answer === true) {
            await recordRevocation(prismaRevocations(db), proxy.shop, { id: customer.id, uids: customer.uids, previousAnswer: true }, null);
          }
        }
        if (consent) {
          result.uids = customer.uids;
        }
      }
    } catch (error) {
      console.error(`IRIOS Media: the customer context could not be read: ${(error as Error).message}`);
    }
  }

  const browserId = consent ? browserUid(proxy.body.browserId) : null;
  if (browserId) {
    result.browserSignature = signBrowser(signingSecret(), proxy.shop, browserId);
  }
  return answer(result);
};

export const loader = () => answer({ error: "Use POST" }, 405);
