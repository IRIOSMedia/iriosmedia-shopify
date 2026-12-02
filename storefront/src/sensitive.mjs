import { cfg } from './config.mjs';

// ---- Sensitive categories -------------------------------------------------------------------------------------
//
// What a shopper looks at in a health category may reveal their health (GDPR, art. 9; DSA, art. 26.3). The page says
// whether it is sensitive (a collection of a sensitive category, a product in one or, with "searches", the search
// results): page data, the same for everyone. On a sensitive page no event of the page is sent and the ads go without
// identifiers, as without consent. Cart events leave the sensitive products out (cart.mjs asks the app which ones).

export function sensitivePage() {
	return !! ( cfg.sensitive && cfg.sensitive.page );
}

export function sensitiveSearches() {
	return !! ( cfg.sensitive && cfg.sensitive.searches );
}

/** Ads of this page type (or of the page, without one) are requested without identifiers. */
export function sensitiveAds( pageType ) {
	return sensitivePage() || ( sensitiveSearches() && ( pageType === 'SEARCH' || pageType === 'SEARCH_BAR' ) );
}

/** Ids of the variants of this page that are sensitive. */
export function sensitiveIds() {
	var ids = {};
	( Array.isArray( cfg.variants ) ? cfg.variants : [] ).forEach( function ( v ) {
		if ( v && v.sensitive ) {
			ids[ String( v.id ) ] = true;
		}
	} );
	return ids;
}

/**
 * The event of this page (its own ones, a chosen variant, a custom one) that may be sent: the same one, without the
 * sensitive products, or null. Nothing at all on a sensitive page; no search with sensitive searches; an event whose
 * products are all sensitive is not sent.
 */
export function allowedEvent( event ) {
	if ( sensitivePage() || ( event.id === 'search' && sensitiveSearches() ) ) {
		return null;
	}
	return withoutProducts( event, sensitiveIds() );
}

/** The event without the products whose id is in `ids`; null if none is left. */
export function withoutProducts( event, ids ) {
	if ( ! Array.isArray( event.products ) ) {
		return event;
	}
	var products = event.products.filter( function ( p ) { return ! ( p && ids[ String( p.id ) ] ); } );
	if ( ! products.length ) {
		return null;
	}
	return products.length === event.products.length ? event : Object.assign( {}, event, { products: products } );
}
