import { addLabel, trackAd } from './ad-info.mjs';
import { cfg, current, selector, state } from './config.mjs';
import { formatPrice, handleOf, requestAds, sizedImage, titlesOf } from './search-ads.mjs';

// ---- Search dropdown (SEARCH_BAR) ------------------------------------------------------------------------------
//
// Shopify's predictive search (Dawn and the themes based on it) lists products as the shopper types. At most one
// sponsored product goes at the top of that list (ANU-6): the auction starts when the shopper stops typing (250 ms)
// and before the search is submitted; when the theme renders the list for that term, it stays hidden until the ad
// arrives, at most 600 ms, and then shows with or without it. The ad is a copy of a row of the list with the ad's
// link, name, image and price, and the organic row of the same product is hidden. Only where the dropdown lists
// products: without that list there is no room for an ad.

export var LIVE_HOLD_MS = 600;
export var LIVE_DELAY_MS = 250;
export var SEARCH_INPUT = selector( 'searchInput', 'input[name="q"]' );
export var LIVE_LIST = selector( 'liveSearchList', '#predictive-search-results-products-list, .predictive-search__results-list, .predictive-search-results__list' );
export var LIVE_TITLE = selector( 'liveSearchTitle', '.predictive-search__item-heading, h3, .resource-card__title, a .visually-hidden' );

export var live = { ads: {}, typedInput: null, timer: null, prefetch: null };

export function liveUnits() {
	return cfg && cfg.sponsored && cfg.sponsored.liveSearch;
}

/** With consent, once the uids are known; without it, at once (contextual ads). */
export function liveSearchEnabled() {
	return !! liveUnits() && state.ready;
}

export function takeLiveAds( term ) {
	var pending = live.ads[ term ] || requestAds( liveUnits(), 'SEARCH_BAR', term ).catch( function () { return []; } );
	delete live.ads[ term ];
	return pending;
}

/** Copy of a row of the dropdown with the ad's product. */
export function fillRow( template, product ) {
	var row = template.cloneNode( true );
	row.classList.add( 'irios-sponsored' );
	row.style.display = '';
	Array.prototype.forEach.call( row.querySelectorAll( '[id]' ), function ( el ) { el.removeAttribute( 'id' ); } );
	row.removeAttribute( 'id' );
	row.removeAttribute( 'aria-selected' );
	Array.prototype.forEach.call( row.querySelectorAll( 'a[href]' ), function ( a ) {
		a.setAttribute( 'href', product.url );
	} );
	titlesOf( row, LIVE_TITLE ).forEach( function ( title ) {
		title.textContent = product.title;
	} );
	var img = row.querySelector( 'img' );
	if ( img ) {
		if ( product.image ) {
			img.setAttribute( 'src', sizedImage( product.image, 150 ) );
			img.removeAttribute( 'srcset' );
			img.setAttribute( 'alt', product.title );
		} else {
			img.remove();
		}
	}
	var price = row.querySelector( '.price' );
	if ( price ) {
		price.textContent = formatPrice( product.price ); // never the cloned row's price
	}
	return row;
}

export function scanLiveSearch() {
	var input = live.typedInput;
	var term = input ? input.value.trim() : '';
	if ( ! term || ! liveSearchEnabled() ) {
		return;
	}
	var list = Array.prototype.find.call( document.querySelectorAll( LIVE_LIST ), function ( el ) {
		return !! el.querySelector( 'a[href*="/products/"]' );
	} );
	if ( ! list ) {
		return; // no dropdown with products
	}
	var template = Array.prototype.find.call( list.children, function ( el ) {
		return ! el.classList.contains( 'irios-sponsored' ) && !! el.querySelector( 'a[href*="/products/"]' );
	} );
	if ( ! template || list.getAttribute( 'data-irios-live-term' ) === term ) {
		return; // already done for this term and this list
	}
	list.setAttribute( 'data-irios-live-term', term );
	Array.prototype.forEach.call( list.querySelectorAll( ':scope > .irios-sponsored' ), function ( el ) { el.remove(); } );
	Array.prototype.forEach.call( list.querySelectorAll( ':scope > [data-irios-hidden]' ), function ( el ) {
		el.style.display = '';
		el.removeAttribute( 'data-irios-hidden' );
	} );
	list.style.transition = 'none';
	list.style.opacity = '0';
	var release = function () {
		list.style.transition = 'opacity .15s ease-in';
		list.style.opacity = '';
	};
	var hold = window.setTimeout( release, LIVE_HOLD_MS );
	takeLiveAds( term )
		.then( function ( ads ) {
			window.clearTimeout( hold );
			var ad = ads && ads[ 0 ];
			if ( ! ad || list.getAttribute( 'data-irios-live-term' ) !== term || ! list.isConnected ) {
				return; // no ad, or the shopper kept typing (it goes into the new list)
			}
			Array.prototype.forEach.call( list.children, function ( row ) {
				var link = row.querySelector( 'a[href*="/products/"]' );
				if ( link && handleOf( link.getAttribute( 'href' ) ) === ad.product.handle ) {
					row.style.display = 'none';
					row.setAttribute( 'data-irios-hidden', '1' );
				}
			} );
			var row = fillRow( template, ad.product );
			list.insertBefore( row, list.firstChild );
			addLabel( row, ad.response, LIVE_TITLE );
			trackAd( row, ad.response, 'SEARCH_BAR' );
		} )
		.catch( function () {} )
		.then( release );
}

if ( cfg && liveUnits() ) {
	document.addEventListener( 'input', function ( e ) {
		var target = e.target;
		if ( ! current() || ! target || typeof target.matches !== 'function' || ! target.matches( SEARCH_INPUT ) || ! liveSearchEnabled() ) {
			return;
		}
		live.typedInput = target;
		var term = target.value.trim();
		window.clearTimeout( live.prefetch );
		if ( term ) {
			// When the shopper stops typing: the auction is ready by the time the dropdown renders that term
			live.prefetch = window.setTimeout( function () {
				live.ads = {};
				live.ads[ term ] = requestAds( liveUnits(), 'SEARCH_BAR', term ).catch( function () { return []; } );
			}, LIVE_DELAY_MS );
		}
	}, true );
	if ( window.MutationObserver ) {
		new window.MutationObserver( function () {
			if ( current() ) {
				window.clearTimeout( live.timer );
				live.timer = window.setTimeout( scanLiveSearch, 50 ); // batches the changes of one render
			}
		} ).observe( document.documentElement, { childList: true, subtree: true } );
	}
}
