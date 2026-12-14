import { addLabel, trackAd } from './ad-info.mjs';
import { auctionLanguage, cfg, selector } from './config.mjs';
import { loadLoader } from './scripts.mjs';
import { adUser } from './session.mjs';

// ---- Sponsored Products ---------------------------------------------------------------------------------------
//
// Search results (SEARCH): one auction with every ad unit, each one asking for as many ads as it has positions. Each
// winner is shown with the theme's own product card: a copy of a result of the page filled with the product's name,
// link, image and price, read at that moment from Shopify (/products/<handle>.js), so price and stock are current. It
// goes at its position with a "Sponsored" label and "About this ad", and the organic result of the same product is
// hidden. A product Shopify does not show (unpublished, removed) is neither shown nor tracked. Load, viewability and
// click are tracked with IriosTracker (bundled in irios-loader.js). Without consent the ads are contextual.

export var GRID_SELECTOR = selector( 'grid', '#product-grid, .product-grid' );
export var ITEM_SELECTOR = selector( 'item', '.grid__item, .product-grid__item' );
export var TITLE_SELECTOR = selector( 'title', '.card__heading, .card-information__text, h3, h2, .product-card a.user-select-text p' );
export var PRICE_SELECTOR = selector( 'price', '.price' );
export var REVEAL_CLASS = 'irios-ads-ready';

/** Creative of a product ad: "native" (documented API); "nativee" with older loaders. */
export function nativeOf( ad ) {
	return ad ? ad.native || ad.nativee : null;
}

/** Shows the results hidden by the anti-flicker style of the search page (they show by themselves after 1.5 s). */
export function revealResults() {
	document.documentElement.classList.add( REVEAL_CLASS );
}

/** Handle of a product URL (/products/<handle>, also with a language prefix such as /es/products/<handle>). */
export function handleOf( url ) {
	try {
		var path = new URL( url, window.location.href ).pathname;
		var match = /\/products\/([^/?#]+)/.exec( path );
		return match ? decodeURIComponent( match[ 1 ] ) : null;
	} catch ( e ) {
		return null;
	}
}

/**
 * The product names of a card. A theme may print the name more than once (Horizon keeps a hidden one for its zoomed-out
 * view): all of them are the product's.
 */
export function titlesOf( item, titleSelector ) {
	return Array.prototype.slice.call( item.querySelectorAll( titleSelector || TITLE_SELECTOR ) );
}

/**
 * The name the shopper sees: the first one on screen, or the first one where there is no layout to tell. Never the copy
 * for screen readers.
 */
export function visibleTitle( item, titleSelector ) {
	var titles = titlesOf( item, titleSelector );
	var shown = titles.filter( function ( el ) {
		return ! el.closest( '.visually-hidden' ) && window.getComputedStyle( el ).display !== 'none';
	} );
	return shown.filter( function ( el ) { return el.getClientRects().length > 0; } )[ 0 ] || shown[ 0 ] || null;
}

/** Handle of the product of a result card: its first link to a product page. */
export function itemHandle( item ) {
	var link = item.querySelector( 'a[href*="/products/"]' );
	return link ? handleOf( link.getAttribute( 'href' ) ) : null;
}

/** Results list of the page. */
export function findGrid() {
	return document.querySelector( GRID_SELECTOR );
}

/** Product results of the list (a search may also list pages and articles). */
export function productItems( grid ) {
	return Array.prototype.filter.call( grid.children, function ( el ) {
		return el.matches( ITEM_SELECTOR ) && ! el.classList.contains( 'irios-sponsored' ) && !! itemHandle( el );
	} );
}

/**
 * Assigns winners to positions: each ad unit's winners, in IRIOS order, fill its positions from lowest to highest.
 * A product that already won in another ad unit is not repeated (its position goes to the organic result).
 */
export function placeWinners( units, responses ) {
	var used = {};
	var placements = [];
	units.forEach( function ( unit ) {
		var positions = unit.positions.slice().sort( function ( a, b ) { return a - b; } );
		var winners = responses
			.filter( function ( r ) {
				var creative = nativeOf( r );
				return r && Number( r.adUnitId ) === Number( unit.adUnit ) && creative && creative.product && creative.product.id;
			} )
			.sort( function ( a, b ) { return ( a.position || 0 ) - ( b.position || 0 ); } );
		var next = 0;
		winners.forEach( function ( r ) {
			var id = String( nativeOf( r ).product.id );
			if ( next >= positions.length || used[ id ] ) {
				return;
			}
			used[ id ] = true;
			placements.push( { position: positions[ next++ ], response: r } );
		} );
	} );
	return placements.sort( function ( a, b ) { return a.position - b.position; } );
}

/** Root of the store's URLs in the page's language (/ or /es/). */
export function routesRoot() {
	var root = window.Shopify && window.Shopify.routes && window.Shopify.routes.root;
	return typeof root === 'string' && root ? root : '/';
}

/**
 * The product of an ad as Shopify shows it now: { handle, title, url, image, price, available } for the variant the
 * ad is about, or null if the store does not show it.
 */
export function fetchProduct( response ) {
	var product = nativeOf( response ).product;
	var handle = handleOf( product.clickUrl || product.url || product.link || '' );
	if ( ! handle ) {
		return Promise.resolve( null );
	}
	return window.fetch( routesRoot() + 'products/' + encodeURIComponent( handle ) + '.js', {
		credentials: 'same-origin',
		headers: { Accept: 'application/json' },
	} )
		.then( function ( r ) { return r.ok ? r.json() : null; } )
		.then( function ( body ) {
			var variant = body && ( body.variants || [] ).filter( function ( v ) { return String( v.id ) === String( product.id ); } )[ 0 ];
			if ( ! variant ) {
				return null;
			}
			var image = ( variant.featured_image && variant.featured_image.src ) || body.featured_image || '';
			return {
				handle: body.handle || handle,
				title: body.title || product.name || '',
				url: routesRoot() + 'products/' + encodeURIComponent( body.handle || handle ) + '?variant=' + variant.id,
				image: typeof image === 'string' ? image : '',
				price: typeof variant.price === 'number' ? variant.price / 100 : null,
				available: variant.available !== false,
			};
		} )
		.catch( function () { return null; } );
}

/** Price in the store's currency and the page's language. */
export function formatPrice( amount ) {
	if ( amount === null || amount === undefined ) {
		return '';
	}
	try {
		return new window.Intl.NumberFormat( auctionLanguage() || undefined, { style: 'currency', currency: cfg.currency || 'EUR' } ).format( amount );
	} catch ( e ) {
		return String( amount );
	}
}

/** Shopify image URL at a given width (its CDN resizes with the width parameter). */
export function sizedImage( src, width ) {
	if ( ! src ) {
		return '';
	}
	var url = src.indexOf( '//' ) === 0 ? 'https:' + src : src;
	return url + ( url.indexOf( '?' ) === -1 ? '?' : '&' ) + 'width=' + width;
}

/**
 * Copy of a result card with the ad's product: links, title, image and price. Quick add, badges and ids of the copy
 * are removed (they belong to the other product).
 */
export function fillCard( template, product ) {
	var item = template.cloneNode( true );
	item.classList.add( 'irios-sponsored' );
	item.style.display = '';
	Array.prototype.forEach.call( item.querySelectorAll( '[id]' ), function ( el ) { el.removeAttribute( 'id' ); } );
	item.removeAttribute( 'id' );
	Array.prototype.forEach.call( item.querySelectorAll( '.quick-add, quick-add-modal, product-form, .card__badge, form' ), function ( el ) {
		el.remove();
	} );
	Array.prototype.forEach.call( item.querySelectorAll( 'a[href]' ), function ( a ) {
		a.setAttribute( 'href', product.url );
	} );
	titlesOf( item ).forEach( function ( heading ) {
		( heading.querySelector( 'a' ) || heading ).textContent = product.title;
	} );
	var images = item.querySelectorAll( 'img' );
	Array.prototype.forEach.call( images, function ( img, i ) {
		if ( i === 0 && product.image ) {
			img.setAttribute( 'src', sizedImage( product.image, 533 ) );
			img.setAttribute( 'srcset', [ 165, 360, 533, 720 ].map( function ( w ) { return sizedImage( product.image, w ) + ' ' + w + 'w'; } ).join( ', ' ) );
			img.setAttribute( 'alt', product.title );
		} else {
			img.remove(); // the template's second image (shown on hover) is of the other product
		}
	} );
	var price = item.querySelector( PRICE_SELECTOR );
	if ( price ) {
		price.textContent = formatPrice( product.price );
	}
	return item;
}

/** Card for a search with no results to copy: link, image, title and price. */
export function plainCard( grid, product ) {
	var item = document.createElement( grid.tagName === 'UL' || grid.tagName === 'OL' ? 'li' : 'div' );
	item.className = 'grid__item irios-sponsored';
	var link = document.createElement( 'a' );
	link.href = product.url;
	link.style.cssText = 'display:block;text-decoration:none;color:inherit;';
	if ( product.image ) {
		var img = document.createElement( 'img' );
		img.src = sizedImage( product.image, 533 );
		img.alt = product.title;
		img.loading = 'lazy';
		img.style.cssText = 'width:100%;height:auto;display:block;';
		link.appendChild( img );
	}
	var title = document.createElement( 'h3' );
	title.className = 'card__heading';
	title.textContent = product.title;
	link.appendChild( title );
	var price = document.createElement( 'div' );
	price.className = 'price';
	price.textContent = formatPrice( product.price );
	link.appendChild( price );
	item.appendChild( link );
	return item;
}

/**
 * Sponsored Products auction for a term. Resolves to [{ position, response, product }] (only the products the store
 * shows), or [] without winners.
 */
export function requestAds( units, pageType, term ) {
	units = ( units || [] ).filter( function ( u ) {
		return u && u.adUnit && u.auth && u.positions && u.positions.length;
	} );
	// Same language as every other auction; irios-loader.js rejects a product auction without a valid one
	var language = auctionLanguage();
	if ( ! units.length || ! term || ! language ) {
		return Promise.resolve( [] );
	}
	return loadLoader()
		.then( function () {
			var loader = new window.IriosLoader( Object.assign( adUser( pageType ), {
				pageType: pageType,
				searchQuery: String( term ).slice( 0, 255 ),
				language: language,
				adUnits: units.map( function ( u ) {
					return { id: u.adUnit, auth: u.auth, type: 'product', maxAds: u.positions.length };
				} ),
			} ) );
			if ( typeof loader.getAds === 'function' ) {
				return Promise.all( units.map( function ( u ) { return loader.getAds( u.adUnit ); } ) )
					.then( function ( lists ) { return [].concat.apply( [], lists ); } );
			}
			return loader.adResponsesPromise; // loaders older than getAds(): all responses at once
		} )
		.then( function ( responses ) {
			var placements = placeWinners( units, responses || [] );
			return Promise.all( placements.map( function ( p ) {
				return fetchProduct( p.response ).then( function ( product ) {
					return product ? { position: p.position, response: p.response, product: product } : null;
				} );
			} ) );
		} )
		.then( function ( list ) {
			return list.filter( Boolean );
		} );
}

/**
 * Places the ad at its position (1 = first) counting only the container's visible elements; if there are fewer,
 * at the end. Ads are placed from lowest to highest position, so each one counts the previous ones.
 */
export function placeAt( container, item, position ) {
	var visible = Array.prototype.filter.call( container.children, function ( el ) {
		return el.style.display !== 'none' && ! el.hidden && [ 'SCRIPT', 'STYLE', 'TEMPLATE' ].indexOf( el.tagName ) === -1;
	} );
	var before = visible[ position - 1 ];
	if ( before ) {
		container.insertBefore( item, before );
	} else {
		container.appendChild( item );
	}
}

/** Inserts the ads into the results list, each at its position, hiding the organic result of the same product. */
export function insertCards( grid, ads ) {
	var template = productItems( grid )[ 0 ] || null;
	ads.forEach( function ( ad ) {
		productItems( grid ).forEach( function ( el ) {
			if ( itemHandle( el ) === ad.product.handle ) {
				el.style.display = 'none';
			}
		} );
	} );
	ads.forEach( function ( ad ) {
		var item = template ? fillCard( template, ad.product ) : plainCard( grid, ad.product );
		placeAt( grid, item, ad.position );
		addLabel( item, ad.response );
		trackAd( item, ad.response, 'SEARCH' );
	} );
	return ads.length;
}

/** Search with no results: an empty list where the theme says there are none, removed if no ads arrive. */
export function emptyResultsGrid() {
	var notice = document.querySelector( selector( 'noResults', '.template-search__results, .template-search .title-wrapper, main .title--primary' ) );
	if ( ! notice || ! notice.parentNode ) {
		return null;
	}
	var list = document.createElement( 'ul' );
	list.className = 'grid product-grid grid--2-col-tablet-down grid--4-col-desktop irios-empty-results';
	list.style.cssText = 'list-style:none;padding:0;';
	notice.parentNode.insertBefore( list, notice.nextSibling );
	return list;
}

export function renderSearchAds() {
	var page = cfg.page || {};
	var sponsored = cfg.sponsored;
	if ( page.pageType !== 'SEARCH' || ! sponsored || ! page.searchQuery ) {
		revealResults();
		return;
	}
	var grid = findGrid() || emptyResultsGrid();
	if ( ! grid || grid.getAttribute( 'data-irios-ads' ) ) {
		revealResults();
		return;
	}
	grid.setAttribute( 'data-irios-ads', '1' );
	requestAds( sponsored.units, 'SEARCH', page.searchQuery )
		.then( function ( ads ) {
			var shown = ads.length ? insertCards( grid, ads ) : 0;
			if ( ! shown && grid.classList.contains( 'irios-empty-results' ) ) {
				grid.remove(); // no sponsored products for a search with no results
			}
		} )
		.catch( function () {} )
		.then( revealResults );
}
