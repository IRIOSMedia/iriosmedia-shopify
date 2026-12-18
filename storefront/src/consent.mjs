import { CONSENT_COOKIE, cfg } from './config.mjs';

// ---- Consent ----------------------------------------------------------------------------------------------------
//
// Four ways to know whether the shopper consents (the Consent setting):
//   shopify_privacy      Shopify's cookie banner, read with its Customer Privacy API (marketing consent)
//   external             a consent platform calls window.IriosShopify.setConsent(true | false)
//   google_consent_mode  the store's cookie banner sets Google Consent Mode v2 (read from window.dataLayer)
//   always               consent is handled elsewhere
// The answer is read in the browser: the store's server never sees it (the app's storefront endpoints get no cookies).

/** The answer: { consent, known }. known false when it could not be read (then nothing is withdrawn). */
export function readConsent() {
	if ( cfg.consentMode === 'always' ) {
		return Promise.resolve( { consent: true, known: true } );
	}
	if ( cfg.consentMode === 'google_consent_mode' ) {
		applyConsentMode();
	}
	if ( cfg.consentMode === 'external' || cfg.consentMode === 'google_consent_mode' ) {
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
	writeConsent( granted );
	return true;
}

function writeConsent( granted ) {
	var secure = window.location.protocol === 'https:' ? '; Secure' : '';
	document.cookie = CONSENT_COOKIE + '=' + ( granted ? '1' : '0' ) + '; Max-Age=31536000; path=/; SameSite=Lax' + secure;
}

/** Calls made before this script loaded, kept by the inline queue of the app embed: [[name, args]]. */
export function earlyCalls() {
	var early = window.IriosShopify;
	return early && early._queued === true && Array.isArray( early._queue ) ? early._queue.slice() : [];
}

/**
 * Runs onChange when the shopper answers: Shopify's cookie banner tells it with an event; the consent commands of
 * Google Consent Mode are read every second (Google's own scripts wrap dataLayer.push too), and so is the stored
 * answer, which another tab of the same browser may have changed (the cookie is shared): this page then follows it.
 */
export function watchConsent( onChange ) {
	if ( cfg.consentMode === 'shopify_privacy' ) {
		document.addEventListener( 'visitorConsentCollected', function () {
			onChange();
		} );
	}
	if ( cfg.consentMode === 'google_consent_mode' ) {
		var seen = cookie( CONSENT_COOKIE );
		window.setInterval( function () {
			var changed = applyConsentMode();
			var stored = cookie( CONSENT_COOKIE );
			var elsewhere = stored !== seen;
			seen = stored;
			if ( changed || elsewhere ) {
				onChange();
			}
		}, 1000 );
	}
}

// ---- Google Consent Mode v2 ---------------------------------------------------------------------------------------
//
// For the google_consent_mode mode: the store's cookie banner sets Google Consent Mode v2 (gtag('consent',
// 'default' | 'update', {...}), kept in window.dataLayer). Yes = ad_storage granted and neither ad_user_data nor
// ad_personalization denied (when the banner does not set those two, ad_storage decides). Only an "update" (the
// shopper's answer) changes a stored answer: many banners set "denied" as the default on every page before they apply
// the answer they kept, and that is not the shopper saying no. The answer goes to the irios_consent cookie, as with an
// external consent platform.

export var gcm = { layer: null, read: 0, defaults: {}, updates: {}, updated: false };

var SIGNALS = [ 'ad_storage', 'ad_user_data', 'ad_personalization' ];

/** A consent command of dataLayer (gtag pushes its arguments object; some banners push an array): [type, params]. */
function consentCommand( entry ) {
	if ( ! entry || typeof entry !== 'object' || entry[ 0 ] !== 'consent' ) {
		return null;
	}
	var type = entry[ 1 ];
	var params = entry[ 2 ];
	return ( type === 'default' || type === 'update' ) && params && typeof params === 'object' ? [ type, params ] : null;
}

/**
 * Reads the consent commands added since the last time; true if there was any. A default for some regions counts for
 * everyone when it denies.
 */
function readConsentMode() {
	var layer = window.dataLayer;
	if ( ! Array.isArray( layer ) ) {
		return false;
	}
	if ( layer !== gcm.layer ) {
		gcm.layer = layer; // a new dataLayer (a script replaced it): read from its start
		gcm.read = 0;
	}
	var read = false;
	for ( ; gcm.read < layer.length; gcm.read++ ) {
		var command = consentCommand( layer[ gcm.read ] );
		if ( ! command ) {
			continue;
		}
		read = true;
		SIGNALS.forEach( function ( signal ) {
			var value = command[ 1 ][ signal ];
			if ( value !== 'granted' && value !== 'denied' ) {
				return;
			}
			if ( command[ 0 ] === 'update' ) {
				gcm.updates[ signal ] = value;
				gcm.updated = true;
			} else if ( gcm.defaults[ signal ] !== 'denied' ) {
				gcm.defaults[ signal ] = value;
			}
		} );
	}
	return read;
}

/** The answer of Google Consent Mode: true, false, or null while there is none. */
export function consentModeAnswer() {
	var merged = {};
	SIGNALS.forEach( function ( signal ) {
		merged[ signal ] = gcm.updates[ signal ] || gcm.defaults[ signal ];
	} );
	if ( ! merged.ad_storage ) {
		return null;
	}
	return merged.ad_storage === 'granted' && merged.ad_user_data !== 'denied' && merged.ad_personalization !== 'denied';
}

/**
 * Applies what Google Consent Mode says, only when there are new consent commands: the shopper's answer (an update)
 * always; a default only when it grants and there is no stored answer yet (a store whose default grants, outside the
 * EU). Returns whether the stored answer changed.
 *
 * Only new commands: an answer this page already applied is never stored again. Another tab of the same browser may
 * have stored a newer one since (the cookie is shared), and storing this page's old answer over it would make the two
 * tabs undo each other forever, each time giving and withdrawing consent (and asking IRIOS Media to erase the
 * shopper).
 */
export function applyConsentMode() {
	if ( cfg.consentMode !== 'google_consent_mode' || ! readConsentMode() ) {
		return false;
	}
	var answer = consentModeAnswer();
	var stored = cookie( CONSENT_COOKIE );
	if ( answer === null || ( ! gcm.updated && ( answer === false || stored === '1' || stored === '0' ) ) ) {
		return false;
	}
	if ( stored === ( answer ? '1' : '0' ) ) {
		return false;
	}
	writeConsent( answer );
	return true;
}
