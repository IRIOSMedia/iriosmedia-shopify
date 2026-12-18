/**
 * IRIOS Media for Shopify — the storefront JS, built from the modules in this folder into
 * extensions/irios-theme/assets/irios.js, which the IRIOS Media app embed loads (npm run build:storefront).
 *
 * The page carries only the store's settings and the page context (printed by the app embed, possibly cached);
 * consent is read in the browser and the uids of a logged-in customer come from the app (/apps/irios/context).
 * Nothing here may break the store: every step is guarded.
 *
 * What each module does:
 *   config       what the page printed, and whether this copy should run at all
 *   consent      the four ways to know whether the shopper consents, and the calls made before this script loaded
 *   context      consent and uids, and what changes when they are known
 *   scripts      loading the IRIOS tracker and loader
 *   session      the per-tab session id
 *   events       the events of the page
 *   cart         the cart events, and the consent and IRIOS id kept on the order
 *   sensitive    sensitive categories: no events of their pages, ads there without identifiers
 *   revoke       consent withdrawn: the app records it, for IRIOS Media to erase the shopper
 *   push         the invitation to push notifications, and the subscription cancelled when consent is withdrawn
 *   search-ads   Sponsored Products in the results
 *   live-search  Sponsored Products in the theme's search dropdown
 *   ad-info      the "About this ad" dialog (DSA, art. 26)
 *   display      image and video placements
 */
import { cfg, readyCallbacks, setApi, shouldRun, state } from './config.mjs';
import { refresh, safe } from './context.mjs';
import { earlyCalls, storeConsent, watchConsent } from './consent.mjs';
import { track } from './events.mjs';
import { loadLoader } from './scripts.mjs';
import { adUser, sessionId } from './session.mjs';
import { renderSearchAds } from './search-ads.mjs';
import { pageHasDisplay, renderDisplay } from './display.mjs';
import { syncCart } from './cart.mjs';
import { scanLiveSearch } from './live-search.mjs';

/** For the external consent mode: the consent platform calls it when the shopper decides. */
export function setConsent( granted ) {
	if ( storeConsent( granted ) ) {
		refresh();
	}
}

if ( shouldRun() ) {
	// setConsent(), track() and onReady() called before this script loaded (a consent platform in the <head>)
	var early = earlyCalls();
	window.IriosShopify = {
		setConsent: setConsent,
		/** Sends a custom event ({id, value} or {id, products}); only with consent */
		track: track,
		/** Runs fn(state) once consent and uids are known */
		onReady: function ( fn ) {
			if ( state.ready ) {
				safe( fn );
			} else {
				readyCallbacks.push( fn );
			}
		},
		// Used by the other parts of this file and by the tests
		_internal: {
			cfg: cfg, state: state, adUser: adUser, loadLoader: loadLoader, sessionId: sessionId, refresh: refresh,
			renderSearchAds: renderSearchAds, renderDisplay: renderDisplay, syncCart: syncCart, scanLiveSearch: scanLiveSearch,
		},
	};
	setApi( window.IriosShopify );

	// The last answer of the consent platform before the consent is read; the other calls as if made now
	early.forEach( function ( call ) {
		if ( call && call[ 0 ] === 'setConsent' ) {
			storeConsent( call[ 1 ] && call[ 1 ][ 0 ] );
		}
	} );
	early.forEach( function ( call ) {
		var fn = call && ( call[ 0 ] === 'track' || call[ 0 ] === 'onReady' ) && window.IriosShopify[ call[ 0 ] ];
		if ( fn ) {
			try {
				fn.apply( null, call[ 1 ] || [] );
			} catch ( e ) {
				// never break the store
			}
		}
	} );

	// irios-loader.js is large: on a page with ads it is fetched now, at the same time as the consent, instead of
	// after it. The auctions still wait for the consent (personalised or contextual).
	try {
		var sponsored = ( cfg.page || {} ).pageType === 'SEARCH' && cfg.sponsored && cfg.sponsored.units.length;
		if ( sponsored || pageHasDisplay() ) {
			loadLoader().catch( function () {} ); // a failure is retried by the auction itself
		}
	} catch ( e ) {
		// never break the storefront
	}

	// The watch starts after the first reading, which may store the answer: that is not a change made in another tab
	refresh();
	watchConsent( refresh );
}
