import { cfg, current, selector, state } from './config.mjs';
import { enqueue } from './events.mjs';
import { browserId } from './revoke.mjs';
import { withoutProducts } from './sensitive.mjs';

// ---- Cart: its events and what the order keeps ---------------------------------------------------------------
//
// Shopify's cart is read from /cart.js, the same for every theme. Each time it changes (a request to /cart/add,
// /cart/change, /cart/update or /cart/clear, watched as network requests), it is compared with the previous one of
// this tab: what went up is add-to-cart, what went down remove-from-cart, each with the difference. The cart page
// sends cart-view. Sensitive products are left out, asking the app which ones are (a product it cannot check counts
// as sensitive).
//
// The order keeps the shopper's answer and, only with a yes, the IRIOS browser id: as cart attributes _irios_consent
// and _irios_uid (hidden in the checkout because of the underscore), which Shopify copies to the order.

export var SNAPSHOT_KEY = 'irios_cart';
export var SENSITIVE_KEY = 'irios_sensitive_variants';
export var CART_REQUEST = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/;
export var cart = { timer: null, viewSent: false, attributesSent: null };

function storage() {
	try {
		return window.sessionStorage;
	} catch ( e ) {
		return null;
	}
}

function read( key ) {
	try {
		var s = storage();
		return s ? JSON.parse( s.getItem( key ) || 'null' ) : null;
	} catch ( e ) {
		return null;
	}
}

function write( key, value ) {
	try {
		var s = storage();
		if ( s ) {
			s.setItem( key, JSON.stringify( value ) );
		}
	} catch ( e ) {}
}

export function fetchCart() {
	return window.fetch( '/cart.js', { credentials: 'same-origin', headers: { Accept: 'application/json' } } )
		.then( function ( r ) { return r.ok ? r.json() : null; } )
		.catch( function () { return null; } );
}

/** Quantity and price of each variant in the cart. */
export function linesOf( body ) {
	var lines = {};
	( body && Array.isArray( body.items ) ? body.items : [] ).forEach( function ( item ) {
		var id = String( item.variant_id );
		var line = lines[ id ] || { quantity: 0, price: undefined };
		line.quantity += Number( item.quantity ) || 0;
		if ( typeof item.final_price === 'number' ) {
			line.price = Math.round( item.final_price ) / 100;
		}
		lines[ id ] = line;
	} );
	return lines;
}

/** add-to-cart and remove-from-cart between two carts, each product with the difference in quantity. */
export function cartChanges( before, after ) {
	var added = [];
	var removed = [];
	var ids = Object.keys( Object.assign( {}, before, after ) );
	ids.forEach( function ( id ) {
		var was = before[ id ] ? before[ id ].quantity : 0;
		var now = after[ id ] ? after[ id ].quantity : 0;
		var price = ( after[ id ] || before[ id ] ).price;
		var product = { id: id, quantity: Math.abs( now - was ) };
		if ( price !== undefined ) {
			product.price = price;
		}
		if ( now > was ) {
			added.push( product );
		} else if ( now < was ) {
			removed.push( product );
		}
	} );
	var events = [];
	if ( added.length ) {
		events.push( { id: 'add-to-cart', products: added } );
	}
	if ( removed.length ) {
		events.push( { id: 'remove-from-cart', products: removed } );
	}
	return events;
}

/**
 * Ids of the sensitive variants among these, asked to the app once per variant and tab. Without sensitive
 * categories nothing is asked; if the app cannot answer, every variant asked about counts as sensitive.
 */
export function sensitiveVariants( ids ) {
	if ( ! cfg.sensitive || ! cfg.sensitive.any || ! ids.length ) {
		return Promise.resolve( {} );
	}
	var known = read( SENSITIVE_KEY ) || {};
	var unknown = ids.filter( function ( id ) { return ! ( id in known ); } );
	var result = function () {
		var sensitive = {};
		ids.forEach( function ( id ) {
			if ( known[ id ] !== false ) {
				sensitive[ id ] = true;
			}
		} );
		return sensitive;
	};
	if ( ! unknown.length ) {
		return Promise.resolve( result() );
	}
	return window.fetch( cfg.urls.sensitive, {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify( { variants: unknown } ),
	} )
		.then( function ( r ) { return r.ok ? r.json() : null; } )
		.then( function ( body ) {
			if ( body && Array.isArray( body.sensitive ) ) {
				var marked = body.sensitive.map( String );
				unknown.forEach( function ( id ) {
					known[ id ] = marked.indexOf( id ) !== -1;
				} );
				write( SENSITIVE_KEY, known );
			}
			return result();
		} )
		.catch( result );
}

/** Sends the cart events, without the sensitive products. */
export function sendCartEvents( events ) {
	var ids = [];
	events.forEach( function ( e ) {
		e.products.forEach( function ( p ) {
			if ( ids.indexOf( p.id ) === -1 ) {
				ids.push( p.id );
			}
		} );
	} );
	return sensitiveVariants( ids ).then( function ( sensitive ) {
		events.forEach( function ( e ) {
			enqueue( withoutProducts( e, sensitive ) );
		} );
	} );
}

/** The cart attributes the order needs: the answer and, only with a yes, the IRIOS browser id. */
export function orderAttributes() {
	var id = state.consent ? browserId() : null;
	return { _irios_consent: state.consent ? '1' : '0', _irios_uid: id || '' };
}

export function syncAttributes( body ) {
	if ( ! body || ! body.item_count ) {
		return null;
	}
	var wanted = orderAttributes();
	var current = body.attributes || {};
	var key = JSON.stringify( wanted );
	if ( ( current._irios_consent || '' ) === wanted._irios_consent && ( current._irios_uid || '' ) === wanted._irios_uid ) {
		return null;
	}
	if ( cart.attributesSent === key ) {
		return null; // already asked for on this page
	}
	cart.attributesSent = key;
	return window.fetch( '/cart/update.js', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify( { attributes: wanted } ),
	} ).catch( function () {} );
}

/** Reads the cart: its events (with consent) and the order attributes. */
export function syncCart() {
	if ( ! window.fetch || ! state.ready ) {
		return Promise.resolve();
	}
	return fetchCart().then( function ( body ) {
		if ( ! body ) {
			return;
		}
		var lines = linesOf( body );
		var before = read( SNAPSHOT_KEY );
		write( SNAPSHOT_KEY, lines );
		var events = before ? cartChanges( before, lines ) : [];
		if ( cfg.shopifyType === 'cart' && ! cart.viewSent ) {
			cart.viewSent = true;
			var products = Object.keys( lines ).map( function ( id ) {
				var p = { id: id, quantity: lines[ id ].quantity };
				if ( lines[ id ].price !== undefined ) {
					p.price = lines[ id ].price;
				}
				return p;
			} );
			if ( products.length ) {
				events.push( { id: 'cart-view', products: products } );
			}
		}
		syncAttributes( body );
		if ( state.consent && events.length ) {
			return sendCartEvents( events );
		}
	} );
}

// ---- checkout-step --------------------------------------------------------------------------------------------
//
// Shopify's checkout is not part of the theme, so this script does not run there: checkout-step is sent when the
// shopper goes to it, with the cart's checkout button (cart page or cart drawer) or a link to /checkout. Never
// sensitive (SEN-2b) and only with consent; it does not hold the navigation, so a slow network may lose it. The
// express buttons (Shop Pay, PayPal…) live in frames of their own and are not seen.

export var CHECKOUT_TRIGGER = selector( 'checkoutButton', '[name="checkout"], a[href*="/checkout"]' );

export function isCheckoutTrigger( target ) {
	return !! ( target && typeof target.closest === 'function' && target.closest( CHECKOUT_TRIGGER ) );
}

if ( cfg ) {
	document.addEventListener( 'click', function ( e ) {
		if ( current() && isCheckoutTrigger( e.target ) ) {
			enqueue( { id: 'checkout-step', value: 'checkout' } );
		}
	}, true );
}

if ( cfg && window.PerformanceObserver ) {
	try {
		new window.PerformanceObserver( function ( list ) {
			var changed = list.getEntries().some( function ( entry ) {
				var url = entry.name || '';
				// Also the app's own attribute update: reading the cart again then finds nothing to do
				return CART_REQUEST.test( url.split( '#' )[ 0 ] );
			} );
			if ( changed && current() ) {
				window.clearTimeout( cart.timer );
				cart.timer = window.setTimeout( syncCart, 300 );
			}
		} ).observe( { type: 'resource', buffered: false } );
	} catch ( e ) {}
}
