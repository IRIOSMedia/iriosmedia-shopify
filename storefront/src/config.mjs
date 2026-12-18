/**
 * What the app embed printed in the page: the store's configuration (window.iriosShopifyConfig, saved by the app),
 * the page context (window.iriosShopifyPage) and the shopper-facing texts in the store's language
 * (window.iriosShopifyTexts). It may be cached with the page, so there is nothing about the visitor in it: consent
 * comes from the browser and the uids of a logged-in customer from /apps/irios/context.
 */

export var SESSION_KEY = 'irios_session_id';
export var DEDUP_MS = 2000;
export var CONSENT_COOKIE = 'irios_consent';

/** Format irios-loader.js requires for the language of a banner, video or product auction: es or es-ES. */
export var LANGUAGE_FORMAT = /^[a-z]{2,3}(-[A-Z]{2,3})?$/;

/**
 * A locale in the format irios-loader.js accepts: es-ES as is, es_ES or es-es rewritten as es-ES and, if the region
 * cannot be used, the language alone (es). null if there is no language in it.
 */
export function normalizeLanguage( value ) {
	if ( typeof value !== 'string' ) {
		return null;
	}
	var parts = value.trim().split( /[-_]/ );
	var language = parts[ 0 ].toLowerCase();
	var tag = parts.length > 1 ? language + '-' + parts[ 1 ].toUpperCase() : language;
	if ( LANGUAGE_FORMAT.test( tag ) ) {
		return tag;
	}
	return LANGUAGE_FORMAT.test( language ) ? language : null;
}

function categoryOf( categories, id ) {
	return id !== null && id !== undefined ? categories[ String( id ) ] || null : null;
}

/**
 * Category of a product: the deepest of its collections in the category tree; on a tie, the lowest id (the same
 * rule as the catalog sent to IRIOS Media). null if none of its collections is in the tree.
 */
export function productCategory( categories, collections ) {
	var best = null;
	var bestId = 0;
	( collections || [] ).forEach( function ( id ) {
		var category = categoryOf( categories, id );
		if ( category && ( ! best || category.depth > best.depth || ( category.depth === best.depth && Number( id ) < bestId ) ) ) {
			best = category;
			bestId = Number( id );
		}
	} );
	return best;
}

/** Variant shown when a product page opens: the selected one if it has stock, else the first with stock, else the first. */
export function defaultVariant( product ) {
	var variants = product.variants || [];
	var selected = variants.filter( function ( v ) { return v.id === product.selectedVariant; } )[ 0 ];
	if ( selected && selected.available ) {
		return selected;
	}
	return variants.filter( function ( v ) { return v.available; } )[ 0 ] || selected || variants[ 0 ] || null;
}

/** Price as the shopper sees it, from Shopify's cents. */
export function fromCents( cents ) {
	return typeof cents === 'number' && isFinite( cents ) ? Math.round( cents ) / 100 : undefined;
}

/**
 * The configuration every module uses, built from what the page printed. null without the IRIOS Media domain and
 * the Store ID: then nothing runs.
 */
export function buildConfig( store, page, texts ) {
	if ( ! store || ! store.jsDomain || ! store.storeId ) {
		return null;
	}
	page = page || {};
	texts = texts || {};
	var categories = store.categories || {};
	var proxy = store.proxyPath || '/apps/irios';
	var pageType = page.type || '';
	var category = null;
	var product = page.product || null;
	var sensitivePage = false;
	var events = [];

	if ( pageType === 'CATEGORY' ) {
		category = categoryOf( categories, page.collection );
		if ( ! category ) {
			// A collection that is not in the category tree (the main menu) is a listing, not a category
			pageType = 'MERCHANDISING';
		} else {
			sensitivePage = category.sensitive;
			events.push( { id: 'category-view', value: category.path } );
		}
	}
	if ( pageType === 'PRODUCT_DETAIL' && product ) {
		category = productCategory( categories, product.collections );
		// A product in any sensitive collection is sensitive
		sensitivePage = ( product.collections || [] ).some( function ( id ) {
			var c = categoryOf( categories, id );
			return !! ( c && c.sensitive );
		} );
		var variant = defaultVariant( product );
		if ( variant ) {
			events.push( { id: 'product-view', products: [ { id: String( variant.id ), price: fromCents( variant.price ), quantity: 1 } ] } );
		}
	}
	var searchQuery = '';
	if ( pageType === 'SEARCH' ) {
		searchQuery = String( page.search || '' ).trim().slice( 0, 255 );
		if ( searchQuery ) {
			events.push( { id: 'search', value: searchQuery } );
		}
	}

	// What the auctions need from each page type; without it, no ads on the page (never another page type)
	var context = { pageType: pageType };
	if ( pageType === 'CATEGORY' || pageType === 'PRODUCT_DETAIL' ) {
		context = category ? { pageType: pageType, category: category.path.split( ' > ' ) } : { pageType: '' };
	} else if ( pageType === 'SEARCH' ) {
		context = searchQuery ? { pageType: pageType, searchQuery: searchQuery } : { pageType: '' };
	}

	var label = store.sponsoredLabel || texts.sponsored || 'Sponsored';
	var display = store.display || null;
	return {
		version: store.version || '',
		jsDomain: store.jsDomain,
		storeId: String( store.storeId ),
		consentMode: store.consentMode || 'shopify_privacy',
		language: normalizeLanguage( page.language ),
		currency: page.currency || '',
		loggedIn: page.customer === true,
		page: context,
		shopifyType: page.shopifyType || '',
		events: events,
		variants: product ? ( product.variants || [] ).map( function ( v ) {
			return { id: v.id, price: fromCents( v.price ), available: !! v.available, sensitive: sensitivePage };
		} ) : [],
		sensitive: { page: sensitivePage, searches: !! store.sensitiveSearches, any: hasSensitive( categories ) },
		sponsored: store.sponsored && store.sponsored.length ? { units: store.sponsored, label: label, liveSearch: liveSearchUnits( store.sponsored ) } : null,
		sponsoredLabel: label,
		display: display ? display.placements.map( function ( p ) {
			return { tag: p.tag, id: p.adUnit, auth: p.auth, type: p.type, device: p.device, position: p.position };
		} ) : [],
		displayInGridAfter: display ? display.gridAfter : 6,
		push: store.push || null,
		urls: {
			context: proxy + '/context',
			revoke: proxy + '/revocations',
			sensitive: proxy + '/sensitive',
			serviceWorker: proxy + '/irios-sw.js',
			serviceWorkerScope: proxy + '/',
		},
		selectors: page.selectors || {},
		adInfo: texts.adInfo || {},
	};
}

/**
 * Sponsored Products in the search dropdown (ANU-6): at most one ad, from the ad unit of the lowest search position.
 */
export function liveSearchUnits( units ) {
	var best = null;
	var lowest = Infinity;
	( units || [] ).forEach( function ( u ) {
		( u.positions || [] ).forEach( function ( p ) {
			if ( p < lowest ) {
				lowest = p;
				best = u;
			}
		} );
	} );
	return best ? [ { adUnit: best.adUnit, auth: best.auth, positions: [ 1 ] } ] : null;
}

function hasSensitive( categories ) {
	return Object.keys( categories ).some( function ( id ) { return categories[ id ] && categories[ id ].sensitive; } );
}

export var cfg = buildConfig( window.iriosShopifyConfig, window.iriosShopifyPage, window.iriosShopifyTexts );

/**
 * Nothing runs without the configuration, or if another copy of the script is already running. The inline queue of
 * early calls printed by the app embed is not a copy: this script takes its place.
 */
export function shouldRun() {
	return !! cfg && ( ! window.IriosShopify || window.IriosShopify._queued === true );
}

/**
 * Where each thing is in this theme's HTML: the defaults fit Dawn, Shopify's standard theme. A theme changes them in
 * the settings of the IRIOS Media app embed (theme editor), without waiting for a version of the app.
 */
export function selector( name, fallback ) {
	var given = cfg && cfg.selectors && cfg.selectors[ name ];
	return typeof given === 'string' && given.trim() ? given : fallback;
}

/**
 * Language of every banner, video and Sponsored Products auction: the page's (Shopify serves each language of the
 * store at its own URL). null if it is not usable: then the auction is skipped, since irios-loader.js would reject it.
 */
export function auctionLanguage() {
	return cfg ? cfg.language : null;
}

// window.IriosShopify of this copy: the listeners of an older copy left on the page must do nothing
var api = null;

export function setApi( value ) {
	api = value;
}

export function current() {
	return window.IriosShopify === api;
}

export var state = { consent: false, uids: [], ready: false, trackerReady: false, queue: [], recent: {}, lastVariant: null, pageEventsSent: false };
export var readyCallbacks = [];
