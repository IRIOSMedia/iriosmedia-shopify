import { DEDUP_MS, cfg, current, selector, state } from './config.mjs';
import { allowedEvent } from './sensitive.mjs';
import { sessionId } from './session.mjs';

// ---- Events -------------------------------------------------------------------------------------------------

export function isDuplicate( event ) {
	var key = JSON.stringify( [ event.id, event.value, event.products ] );
	var now = Date.now();
	var last = state.recent[ key ];
	state.recent[ key ] = now;
	return last !== undefined && now - last < DEDUP_MS;
}

export function send( event ) {
	if ( isDuplicate( event ) ) {
		return;
	}
	var payload = {};
	Object.keys( event ).forEach( function ( k ) {
		payload[ k ] = event[ k ];
	} );
	payload.storeId = String( cfg.storeId ); // the IRIOS tracker requires it as text
	payload.sessionId = sessionId();
	payload.uids = state.uids;
	payload.consent = { gdpr: true }; // only sent with consent
	try {
		new window.IriosEvent( [ payload ] );
	} catch ( e ) {
		// never break the store
	}
}

export function flush() {
	if ( ! state.consent || ! state.trackerReady ) {
		return;
	}
	state.queue.splice( 0 ).forEach( send );
}

/**
 * Queues an event of the page ({id, value} or {id, products}) until the tracker is loaded. Without consent, it is
 * dropped; with something sensitive, it goes without the sensitive products or not at all (allowedEvent).
 */
export function track( event ) {
	if ( event && event.id ) {
		enqueue( allowedEvent( event ) );
	}
}

/** Cart events go as they come: cart.mjs already left the sensitive products out. */
export function enqueue( event ) {
	if ( ! event || ! event.id || ( state.ready && ! state.consent )
		|| ( Array.isArray( event.products ) && ! event.products.length ) ) {
		return;
	}
	state.queue.push( event );
	flush();
}

/** Events of this page: page-view, plus the ones of its type (category-view, product-view, search). */
export function pageEvents() {
	var events = [ { id: 'page-view', value: window.location.pathname } ];
	( cfg.events || [] ).forEach( function ( e ) {
		if ( e && e.id === 'product-view' && e.products && e.products[ 0 ] ) {
			state.lastVariant = e.products[ 0 ].id;
		}
		events.push( e );
	} );
	return events;
}

/** The variant field of the product form: Dawn and most themes keep the chosen variant in its `id` field. */
export var VARIANT_FIELD = selector( 'variantField', 'form[action*="/cart/add"] [name="id"]' );

/**
 * Product page: the variant the shopper chooses sends its product-view, unless it is the one already reported.
 * Read from the product form's `id` field or, if there is none, from the ?variant= of the URL.
 */
export function chosenVariant() {
	var variants = cfg.variants;
	if ( ! Array.isArray( variants ) || ! variants.length ) {
		return;
	}
	var field = document.querySelector( VARIANT_FIELD );
	var id = field && field.value ? field.value : ( /[?&]variant=(\d+)/.exec( window.location.search ) || [] )[ 1 ];
	var variant = variants.filter( function ( v ) { return String( v.id ) === String( id ); } )[ 0 ];
	if ( ! variant || String( variant.id ) === String( state.lastVariant ) ) {
		return;
	}
	state.lastVariant = String( variant.id );
	var item = { id: String( variant.id ), quantity: 1 };
	if ( typeof variant.price === 'number' ) {
		item.price = variant.price;
	}
	track( { id: 'product-view', products: [ item ] } );
}

if ( cfg && cfg.shopifyType === 'product' && Array.isArray( cfg.variants ) && cfg.variants.length > 1 ) {
	document.addEventListener( 'change', function () {
		if ( current() ) {
			window.setTimeout( chosenVariant, 0 ); // after the theme updates the variant field
		}
	}, true );
	// Themes may set the field without a change event: checked every second too
	window.setInterval( function () {
		if ( current() ) {
			chosenVariant();
		}
	}, 1000 );
}
