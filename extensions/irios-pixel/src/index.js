import { register } from '@shopify/web-pixels-extension';

// The cookie the storefront JS of the app reads (storefront/src/push.mjs) and deletes when it shows the invitation.
// A day at most: "after a purchase" means the next store page, or the next visit if the shopper leaves.
const PURCHASE_COOKIE = 'irios_purchase=1; path=/; max-age=86400; samesite=lax';

register( ( { analytics, browser } ) => {
	analytics.subscribe( 'checkout_completed', () => {
		Promise.resolve( browser.cookie.set( PURCHASE_COOKIE ) ).catch( () => {} );
	} );
} );
