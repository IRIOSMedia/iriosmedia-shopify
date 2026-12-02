import { cfg } from './config.mjs';

// ---- Consent withdrawn: erase the shopper in IRIOS Media ------------------------------------------------------
//
// The browser reports the withdrawal to the app (POST /apps/irios/revocations), which records it, and the IRIOS Media
// sync service erases the shopper. Shopify gives the app's storefront endpoints no cookies, so the browser sends its
// IRIOS id (irs1P) itself, with the signature the app gave for that id while consent was active: nobody can ask to
// erase another browser. The cookie is cleared only once the request is done; if the page is left before that, the
// next page finds the cookie without consent and sends the revocation again (the app records it once).

export var BROWSER_COOKIE = 'irs1P';
export var SIGNATURE_KEY = 'irios_browser_signature';
var pending = null;

function cookie( name ) {
	var match = new RegExp( '(?:^|;\\s*)' + name + '=([^;]*)' ).exec( document.cookie );
	return match ? decodeURIComponent( match[ 1 ] ) : null;
}

export function browserId() {
	return cookie( BROWSER_COOKIE );
}

export function hasBrowserId() {
	return !! browserId();
}

export function clearBrowserId() {
	document.cookie = BROWSER_COOKIE + '=; Max-Age=0; path=/';
}

/** The signature the app gave for this browser id, if it is the current one. */
export function signature() {
	try {
		var stored = JSON.parse( window.localStorage.getItem( SIGNATURE_KEY ) || 'null' );
		return stored && stored.id === browserId() ? stored.signature : null;
	} catch ( e ) {
		return null;
	}
}

export function storeSignature( id, value ) {
	try {
		window.localStorage.setItem( SIGNATURE_KEY, JSON.stringify( { id: id, signature: value } ) );
	} catch ( e ) {}
}

export function forgetSignature() {
	try {
		window.localStorage.removeItem( SIGNATURE_KEY );
	} catch ( e ) {}
}

/** Sends the revocation, then clears the browser id. Once at a time. */
export function revoke() {
	if ( pending ) {
		return pending;
	}
	var sent;
	try {
		sent = window.fetch ? window.fetch( cfg.urls.revoke, {
			method: 'POST',
			credentials: 'same-origin',
			keepalive: true, // still sent if the shopper leaves the page
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify( { browserId: browserId(), signature: signature() } ),
		} ) : Promise.resolve();
	} catch ( e ) {
		sent = Promise.resolve();
	}
	pending = Promise.resolve( sent ).catch( function () {} ).then( function () {
		clearBrowserId();
		forgetSignature();
		pending = null;
	} );
	return pending;
}
