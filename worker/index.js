const API = "https://firestore.googleapis.com/v1";

function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}
function b64url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function utf8b64url(value) { return b64url(new TextEncoder().encode(value)); }
function pemToArrayBuffer(pem) {
  const clean = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
function valueToNative(value = {}) {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(valueToNative);
  if ("mapValue" in value) return fieldsToNative(value.mapValue.fields || {});
  return null;
}
function fieldsToNative(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, valueToNative(value)]));
}
function nativeToFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) fields[key] = { nullValue: null };
    else if (typeof value === "string" && /At$/.test(key) && !Number.isNaN(Date.parse(value))) fields[key] = { timestampValue: value };
    else if (typeof value === "string") fields[key] = { stringValue: value };
    else if (typeof value === "boolean") fields[key] = { booleanValue: value };
    else if (typeof value === "number") fields[key] = Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    else fields[key] = { stringValue: String(value) };
  }
  return fields;
}
function docId(name) { return name.split("/").pop(); }
function decodeDoc(doc) { return { id: docId(doc.name), ...fieldsToNative(doc.fields || {}), _updateTime: doc.updateTime || null }; }

async function accessToken(env) {
  const account = JSON.parse(env.SERVICE_ACCOUNT_JSON || "{}");
  if (!account.client_email || !account.private_key || !account.project_id) throw new Error("SERVICE_ACCOUNT_JSON is missing required service account fields.");
  const now = Math.floor(Date.now() / 1000);
  const header = utf8b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = utf8b64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3500
  }));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey("pkcs8", pemToArrayBuffer(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const assertion = `${unsigned}.${b64url(signature)}`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) throw new Error(tokenData.error_description || "Could not obtain Google access token.");
  return { token: tokenData.access_token, projectId: account.project_id };
}
async function firestore(env, path, token, options = {}) {
  const url = `${API}/projects/${env.PROJECT_ID || path.projectId || ""}/databases/(default)/documents${path.url || ""}`;
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || `Firestore request failed (${response.status}).`;
    const error = new Error(message); error.status = response.status; throw error;
  }
  return data;
}
async function queryBooking(projectId, token, bookingReference, ticketId) {
  const url = `/documents:runQuery`;
  const body = { structuredQuery: {
    from: [{ collectionId: "bookings" }],
    where: { compositeFilter: { op: "AND", filters: [
      { fieldFilter: { field: { fieldPath: "bookingReference" }, op: "EQUAL", value: { stringValue: bookingReference } } },
      { fieldFilter: { field: { fieldPath: "ticketId" }, op: "EQUAL", value: { stringValue: ticketId } } }
    ] } }, limit: 1
  } };
  const data = await firestore({ PROJECT_ID: projectId }, { url }, token, { method: "POST", body });
  const doc = data.find(row => row.document)?.document;
  return doc ? decodeDoc(doc) : null;
}
async function queryBags(projectId, token, bookingId) {
  const body = { structuredQuery: { from: [{ collectionId: "baggage" }], where: { fieldFilter: { field: { fieldPath: "bookingId" }, op: "EQUAL", value: { stringValue: bookingId } } }, limit: 10 } };
  const data = await firestore({ PROJECT_ID: projectId }, { url: "/documents:runQuery" }, token, { method: "POST", body });
  return data.filter(row => row.document).map(row => decodeDoc(row.document));
}
async function getDocument(projectId, token, collection, id) {
  try {
    const d = await firestore({ PROJECT_ID: projectId }, { url: `/documents/${collection}/${encodeURIComponent(id)}` }, token);
    return decodeDoc(d);
  } catch (e) { if (e.status === 404) return null; throw e; }
}
async function commitCheckin(projectId, token, booking, bookingFields, baggageRecords) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const writes = [{
    update: {
      name: `${root}/bookings/${encodeURIComponent(booking.id)}`,
      fields: nativeToFields(bookingFields)
    },
    updateMask: { fieldPaths: Object.keys(bookingFields) },
    currentDocument: { updateTime: booking._updateTime }
  }];
  for (const bag of baggageRecords) {
    const fields = { ...bag };
    delete fields.id;
    writes.push({
      update: {
        name: `${root}/baggage/${encodeURIComponent(bag.id)}`,
        fields: nativeToFields(fields)
      },
      currentDocument: { exists: false }
    });
  }
  return firestore({ PROJECT_ID: projectId }, { url: "/documents:commit" }, token, { method: "POST", body: { writes } });
}
function safeBooking(b) {
  const keys = ["id", "bookingReference", "ticketId", "passengerName", "flightId", "flightNumber", "originAirportCode", "originAirportName", "destinationAirportCode", "destinationAirportName", "departureAt", "arrivalAt", "seatNumber", "fareClass", "checkInStatus", "boardingStatus", "baggageCount", "gate", "boardingGroup", "status"];
  const result = Object.fromEntries(keys.filter(k => b[k] !== undefined).map(k => [k, b[k]]));
  if (Array.isArray(b.bags)) result.bags = b.bags.map(x => ({ id: x.id, tagId: x.tagId, status: x.status, carousel: x.carousel }));
  return result;
}
function validLookup(body) {
  const bookingReference = String(body.bookingReference || "").trim().toUpperCase();
  const ticketId = String(body.ticketId || "").trim().toUpperCase();
  if (!/^BLN[A-Z0-9]{5}$/.test(bookingReference) || !/^BLT-[A-Z0-9]{7}$/.test(ticketId)) throw new Error("Enter a valid booking reference and ticket ID.");
  return { bookingReference, ticketId };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";
    if (allowedOrigin !== "*" && origin && origin !== allowedOrigin) return json({ ok: false, error: "Origin not allowed." }, 403, allowedOrigin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    } });
    if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405, allowedOrigin);
    const path = new URL(request.url).pathname;
    if (!['/api/kiosk/lookup', '/api/kiosk/checkin'].includes(path)) return json({ ok: false, error: "Not found." }, 404, allowedOrigin);
    try {
      const body = await request.json();
      const { bookingReference, ticketId } = validLookup(body);
      const { token, projectId } = await accessToken(env);
      const booking = await queryBooking(projectId, token, bookingReference, ticketId);
      if (!booking) return json({ ok: false, error: "Booking not found. Check your booking reference and ticket ID." }, 404, allowedOrigin);
      if (path.endsWith("/lookup")) {
        const flight = await getDocument(projectId, token, "flights", booking.flightId);
        const bags = await queryBags(projectId, token, booking.id);
        const merged = { ...booking, ...(flight ? { flightNumber: flight.flightNumber || booking.flightNumber, originAirportCode: flight.originAirportCode || booking.originAirportCode, originAirportName: flight.originAirportName || booking.originAirportName, destinationAirportCode: flight.destinationAirportCode || booking.destinationAirportCode, destinationAirportName: flight.destinationAirportName || booking.destinationAirportName, departureAt: flight.departureAt || booking.departureAt, arrivalAt: flight.arrivalAt || booking.arrivalAt, gate: flight.gate || booking.gate || "", baggageCarousel: flight.baggageCarousel || "", flightStatus: flight.flightStatus || "", boardingGroup: flight.boardingGroup || "GENERAL" } : {}), bags };
        return json({ ok: true, booking: safeBooking(merged) }, 200, allowedOrigin);
      }
      if (booking.checkInStatus === "Checked-in") return json({ ok: false, error: "This passenger is already checked in." }, 409, allowedOrigin);
      if (booking.status !== "Confirmed") return json({ ok: false, error: "This booking is not eligible for check-in." }, 409, allowedOrigin);
      const bagCount = Math.max(0, Math.min(3, Number.parseInt(body.bagCount || 0, 10) || 0));
      const flight = await getDocument(projectId, token, "flights", booking.flightId);
      if (!flight) return json({ ok: false, error: "The flight record could not be found." }, 404, allowedOrigin);
      if (["Cancelled", "Departed", "Arrived"].includes(flight.flightStatus) || new Date(flight.departureAt).getTime() <= Date.now()) return json({ ok: false, error: "Check-in is no longer available for this flight." }, 409, allowedOrigin);
      if (!booking._updateTime) return json({ ok: false, error: "The booking could not be safely locked. Please retry at the counter." }, 409, allowedOrigin);
      const bags = [];
      for (let i = 0; i < bagCount; i++) {
        const id = crypto.randomUUID().replace(/-/g, "").toUpperCase();
        const tagId = `BAG-${id.slice(0, 8)}`;
        bags.push({
          id,
          tagId,
          bookingId: booking.id,
          bookingReference: booking.bookingReference,
          ticketId: booking.ticketId,
          passengerUid: booking.passengerUid,
          passengerName: booking.passengerName,
          flightId: booking.flightId,
          flightNumber: booking.flightNumber,
          originAirportCode: booking.originAirportCode,
          destinationAirportCode: booking.destinationAirportCode,
          carousel: flight?.baggageCarousel || "TBA",
          status: "Accepted",
          createdAt: new Date().toISOString()
        });
      }
      await commitCheckin(projectId, token, booking, {
        checkInStatus: "Checked-in",
        checkedInAt: new Date().toISOString(),
        baggageCount: bagCount,
        boardingStatus: "Ready to board"
      }, bags);
      const updated = { ...booking, checkInStatus: "Checked-in", boardingStatus: "Ready to board", baggageCount: bagCount, gate: flight?.gate || booking.gate || "", boardingGroup: flight?.boardingGroup || "GENERAL", bags };
      return json({ ok: true, booking: safeBooking(updated), bags }, 200, allowedOrigin);
    } catch (error) {
      const conflict = /precondition|updateTime|already exists/i.test(error.message || "");
      const status = conflict ? 409 : (error.status || 400);
      const message = conflict ? "This booking was updated by another kiosk or counter. Please look it up again." : (error.message || "Kiosk request failed.");
      return json({ ok: false, error: message }, status, allowedOrigin);
    }
  }
};
