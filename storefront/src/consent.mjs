import { CONSENT_COOKIE, cfg } from './config.mjs';

// ---- Consent ----------------------------------------------------------------------------------------------------
//
// Three ways to know whether the shopper consents (the Consent setting):
//   shopify_privacy  Shopify's cookie banner, read with its Customer Privacy API (marketing consent)
//   external         a consent platform calls window.IriosShopify.setConsent(true | false)
//   always           consent is handled elsewhere
// The answer is read in the browser: the store's server never sees it (the app's storefront endpoints get no cookies).

/** The answer: { consent, known }. known false when it could not be read (then nothing is withdrawn). */
export function readConsent() {
	if ( cfg.consentMode === 'always' ) {
		return Promise.resolve( { consent: true, known: true } );
	}
	if ( cfg.consentMode === 'external' ) {
		var value = cookie( CONSENT_COOKIE );
		return Promise.resolve( { consent: value === '1', known: true } );
	}
	return shopifyPrivacy().then( function ( privacy ) {
		return privacy
			? { consent: privacy.marketingAllowed() === true, known: true }
			: { consent: false, known: false };
	}, function () {
		return { consent: false, known: false };
	} );
}

export function cookie( name ) {
	var match = new RegExp( '(?:^|;\\s*)' + name + '=([^;]*)' ).exec( document.cookie );
	return match ? match[ 1 ] : null;
}

var privacyPromise = null;

/** Shopify's Customer Privacy API, loaded once; null if the store does not have it. */
export function shopifyPrivacy() {
	if ( ! privacyPromise ) {
		privacyPromise = new Promise( function ( resolve ) {
			var shopify = window.Shopify;
			if ( shopify && shopify.customerPrivacy && typeof shopify.customerPrivacy.marketingAllowed === 'function' ) {
				resolve( shopify.customerPrivacy );
				return;
			}
			if ( ! shopify || typeof shopify.loadFeatures !== 'function' ) {
				resolve( null );
				return;
			}
			shopify.loadFeatures( [ { name: 'consent-tracking-api', version: '0.1' } ], function ( error ) {
				var api = window.Shopify && window.Shopify.customerPrivacy;
				resolve( ! error && api && typeof api.marketingAllowed === 'function' ? api : null );
			} );
		} );
	}
	return privacyPromise;
}

/** For the external mode: the consent platform calls it when the shopper decides. false if it does not apply. */
export function storeConsent( granted ) {
	if ( cfg.consentMode !== 'external' ) {
		return false;
	}
	var secure = window.location.protocol === 'https:' ? '; Secure' : '';
	document.cookie = CONSENT_COOKIE + '=' + ( granted ? '1' : '0' ) + '; Max-Age=31536000; path=/; SameSite=Lax' + secure;
	return true;
}

/** Calls made before this script loaded, kept by the inline queue of the app embed: [[name, args]]. */
export function earlyCalls() {
	var early = window.IriosShopify;
	return early && early._queued === true && Array.isArray( early._queue ) ? early._queue.slice() : [];
}

/** Runs onChange when the shopper answers Shopify's cookie banner. */
export function watchShopifyConsent( onChange ) {
	if ( cfg.consentMode === 'shopify_privacy' ) {
		document.addEventListener( 'visitorConsentCollected', function () {
			onChange();
		} );
	}
}
