import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>IRIOS Media for Shopify</h1>
        <p className={styles.text}>
          Connect your store with IRIOS Media, a retail media network that lets brands advertise inside your online store.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Sponsored Products</strong>. Ads that look like normal
            products in your search results.
          </li>
          <li>
            <strong>Display ads</strong>. Image and video banners in your
            category and product pages.
          </li>
          <li>
            <strong>Push notifications</strong>. Offers from brands, only for
            shoppers who allow them.
          </li>
        </ul>
      </div>
    </div>
  );
}
