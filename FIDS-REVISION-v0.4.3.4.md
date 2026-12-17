# Blyns Airlines — FIDS Integration Fix v0.4.3.4

**Date:** 17 December 2026  
**Based on:** User-uploaded `Blyns_Airlines_FIDS_Revision_v0.4.3.3(1).zip`  
**Scope:** FIDS data/feature integration only. Existing visual design, HTML markup, CSS, page structure, Firebase configuration, Firestore Rules and collections are unchanged.

## Fixed integrations

1. **Airport local cancellation:** `flightOperations.status = "cancelled"` is now surfaced as Cancelled on FIDS even when the Airline status is Delayed. An Airline cancellation remains authoritative.
2. **FIDS visibility:** Operations with `showOnFids === false` are removed from Main, Departures, Arrivals and the ticker. Missing `showOnFids` remains visible for compatibility with existing records.
3. **Visibility restoration:** When an operation changes from hidden to visible, a short-lived FIDS update highlight is generated. Hiding an operation does not leave a stale ticker message for that operation.
4. **Status normalization:** `cancel`, `canceled` and `cancellation` normalize to `cancelled`; gate-change aliases normalize to `gate-change`.
5. **Airline status link:** Flight lookup uses the canonical `flightOperations.flightId` to match the Firestore document ID or `flights.flightId`. It also supports safe legacy recovery if the old value was an `aircraftId`, but only where airport/time data makes the matching flight unambiguous. Ambiguous links are not guessed.
6. **Unknown status:** If no linked flight can be resolved, FIDS now shows Unknown / Flight Status Unavailable instead of incorrectly presenting Scheduled.
7. **Existing change alerts:** Flight status, local status, gate, schedule, route, aircraft, counter and baggage-belt changes continue to feed row highlights and the ticker. Flight-level highlights also resolve through a recovered legacy link.

## Files changed

- `assets/js/fids.js` — integration logic only.

## Files deliberately unchanged

- `fids.html`
- `fids-departures.html`
- `fids-arrivals.html`
- `assets/css/fids.css`

No changes were made to Airline Admin, Airport Admin, Firebase configuration, Firestore rules, collections, fields, indexes, or backend services.

## Installation

Replace only `assets/js/fids.js` in the existing `blynsairlines` repository. Keep all HTML and CSS files as they are. Commit and push to `origin`, then verify the Cloudflare Pages deployment.

## Verification

- JavaScript module syntax: passed.
- Logic tests: passed for canonical Flight ID lookup, safe legacy lookup, ambiguity rejection, `showOnFids` default/hidden behavior, local/airline cancellation precedence, cancellation aliases, unknown status, and legacy-linked update matching.
- HTML and CSS: byte-for-byte unchanged from the uploaded v0.4.3.3(1) archive.
- Firebase live listener / deployed display: not testable from this offline package; verify in the user's Firebase and Cloudflare project.
