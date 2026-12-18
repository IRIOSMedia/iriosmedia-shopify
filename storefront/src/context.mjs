import { cfg, readyCallbacks, state } from './config.mjs';
import { syncCart } from './cart.mjs';
import { readConsent } from './consent.mjs';
import { renderDisplay } from './display.mjs';
import { flush, pageEvents, track } from './events.mjs';
import { browserId, hasBrowserId, revoke, signature, storeSignature } from './revoke.mjs';
import { start, stop } from './scripts.mjs';
import { renderSearchAds } from './search-ads.mjs';
import { pushOnPage } from './push.mjs';

// ---- Context: consent (from the browser) and the uids of a logged-in customer (from the app) -------------------

/**
 * Asks the app (POST /apps/irios/context) only when there is something to ask: a logged-in customer (to record
 * their answer, CON-1, and, with consent, get their hashed identifiers) or a browser id with consent and no
 * signature yet (needed to withdraw consent later). Anonymous shoppers otherwise cost no request.
 */
export function needsServer( consent ) {
	return cfg.loggedIn || ( consent && hasBrowserId() && ! signature() );
}

export function fetchServerContext( consent ) {
	if ( ! window.fetch || ! needsServer( consent ) ) {
		return Promise.resolve( { uids: [] } );
	}
	var id = consent ? browserId() : null;
	return window.fetch( cfg.urls.context, {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify( { consent: consent, browserId: id } ),
	} )
		.then( function ( r ) { return r.ok ? r.json() : {}; } )
		.then( function ( body ) {
			if ( id && body && typeof body.browserSignature === 'string' ) {
				storeSignature( id, body.browserSignature );
			}
			return { uids: body && Array.isArray( body.uids ) ? body.uids : [] };
		} )
		.catch( function () { return { uids: [] }; } );
}

export function refresh() {
	return readConsent().then( function ( answer ) {
		return fetchServerContext( answer.consent ).then( function ( server ) {
			return apply( { consent: answer.consent, known: answer.known, uids: server.uids } );
		} );
	} );
}

/** Applies the consent and the uids. */
export function apply( context ) {
	var consent = !! context.consent;
	state.uids = consent && Array.isArray( context.uids ) ? context.uids : [];
	if ( consent && ! state.consent ) {
		start();
	} else if ( ! consent && state.consent ) {
		stop( context.known );
	} else if ( ! consent && context.known && hasBrowserId() ) {
		// A withdrawal whose revocation did not finish (the shopper left the page): sent again
		revoke();
	}
	state.consent = consent;
	var first = ! state.ready;
	state.ready = true;
	if ( ! consent ) {
		state.queue = []; // events of this page before knowing there is no consent: dropped
	} else if ( ! state.pageEventsSent ) {
		// The page's events once per page: on load, or when consent is given while on it
		state.pageEventsSent = true;
		pageEvents().forEach( track );
		safe( pushOnPage );
	}
	flush();
	safe( syncCart );
	if ( first ) {
		// Ads once the consent (and with it the uids) is known: personalised with consent, contextual without it
		safe( renderSearchAds );
		safe( renderDisplay );
		readyCallbacks.splice( 0 ).forEach( function ( fn ) { safe( fn ); } );
	}
	return state;
}

export function safe( fn ) {
	try {
		fn( state );
	} catch ( e ) {
		// never break the storefront
	}
}
