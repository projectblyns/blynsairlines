const DB_ROOT = "https://firestore.googleapis.com/v1/projects";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TIME_FIELDS = new Set([
  "scheduledDeparture", "scheduledArrival", "estimatedDeparture", "estimatedArrival",
  "createdAt", "updatedAt", "expiresAt", "processedAt"
]);

const ACCESS = {
  airline: {
    read: ["airports", "aircraft", "seatMaps", "flights", "faresPackages"],
    write: ["aircraft", "seatMaps", "flights", "faresPackages"]
  },
  airport: {
    read: ["airports", "terminals", "gates", "counters", "baggageBelts", "flightOperations", "flights", "staff"],
    write: ["airports", "terminals", "gates", "counters", "baggageBelts", "flightOperations", "staff"]
  }
};

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeBase64url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  let diff = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}

async function signSession(payload, secret) {
  const encoded = base64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return `${encoded}.${base64url(new Uint8Array(signature))}`;
}

async function verifySession(token, secret) {
  if (!token || !secret || !token.includes(".")) return null;
  const [encoded, signature] = token.split(".", 2);
  const expected = await signSessionFromEncoded(encoded, secret);
  if (!constantTimeEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64url(encoded)));
    if (!payload || !["airline", "airport"].includes(payload.portal) || !Number.isFinite(payload.exp) || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function signSessionFromEncoded(encoded, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return base64url(new Uint8Array(signature));
}

function pemToDer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "").replace(/-----END PRIVATE KEY-----/g, "").replace(/\s/g, "");
  return decodeBase64url(body.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, ""));
}

async function firebaseAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessTokenExpiresAt > now + 60) return cachedAccessToken;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON belum ditetapkan dalam Cloudflare.");
  const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (!account.client_email || !account.private_key) throw new Error("Service account Firebase tidak lengkap.");
  const header = base64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  })));
  const unsigned = `${header}.${claims}`;
  const privateKey = await crypto.subtle.importKey(
    "pkcs8", pemToDer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${base64url(new Uint8Array(signature))}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) throw new Error("Google OAuth tidak dapat mengesahkan service account. Semak secret dan IAM role.");
  cachedAccessToken = result.access_token;
  cachedAccessTokenExpiresAt = now + Number(result.expires_in || 3600);
  return cachedAccessToken;
}

function encodeValue(value, key = "") {
  if (value === null || value === undefined) return { nullValue: null };
  if (TIME_FIELDS.has(key) && typeof value === "string" && value.trim()) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return { timestampValue: date.toISOString() };
  }
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(item => encodeValue(item)) } };
  if (typeof value === "object") {
    const fields = {};
    for (const [childKey, childValue] of Object.entries(value)) fields[childKey] = encodeValue(childValue, childKey);
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function decodeValue(value) {
  if (!value) return null;
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields) {
  const output = {};
  for (const [key, value] of Object.entries(fields || {})) output[key] = decodeValue(value);
  return output;
}

function docId(document) {
  return document.name.split("/").pop();
}

function cleanForBrowser(collection, data) {
  const result = { ...data };
  if (collection === "staff") {
    result.pinConfigured = Boolean(result.pinHash);
    delete result.pinHash;
    delete result.pinSalt;
    delete result.pinAlgorithm;
    delete result.pinIterations;
  }
  return result;
}

function databaseRoot(env) {
  const projectId = env.FIREBASE_PROJECT_ID || "blynsairsystem";
  return `${DB_ROOT}/${projectId}/databases/(default)/documents`;
}

async function firestoreRequest(env, path, options = {}) {
  const accessToken = await firebaseAccessToken(env);
  const response = await fetch(`${databaseRoot(env)}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", ...(options.headers || {}) }
  });
  const bodyText = await response.text();
  let body = {};
  try { body = bodyText ? JSON.parse(bodyText) : {}; } catch { body = {}; }
  if (!response.ok) {
    const message = body.error?.message || `Firestore REST request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return body;
}

async function getDocument(env, collection, id) {
  try {
    const result = await firestoreRequest(env, `/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`);
    return decodeFields(result.fields || {});
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function listDocuments(env, collection, field, value) {
  if (field && value !== undefined) {
    const result = await firestoreRequest(env, ":runQuery", {
      method: "POST",
      body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: encodeValue(value) } },
        limit: 100
      } })
    });
    return (Array.isArray(result) ? result : []).filter(item => item.document).map(item => ({
      id: docId(item.document), ...cleanForBrowser(collection, decodeFields(item.document.fields || {}))
    }));
  }
  const output = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await firestoreRequest(env, `/${encodeURIComponent(collection)}?${query.toString()}`);
    for (const document of result.documents || []) {
      output.push({ id: docId(document), ...cleanForBrowser(collection, decodeFields(document.fields || {})) });
    }
    pageToken = result.nextPageToken || "";
    if (!pageToken) break;
  }
  return output;
}

async function saveDocument(env, collection, id, data) {
  const fields = {};
  for (const [key, value] of Object.entries(data)) fields[key] = encodeValue(value, key);
  await firestoreRequest(env, `/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
    method: "PATCH", body: JSON.stringify({ fields })
  });
}

async function deleteDocument(env, collection, id) {
  await firestoreRequest(env, `/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

function makeOperationId(flightId, airportId, operationType) {
  return `${flightId}__${airportId}__${operationType}`.replace(/[^A-Za-z0-9_-]/g, "_");
}

async function ensureFlightOperations(env, flight, previousFlight) {
  const changedRoute = previousFlight && (
    previousFlight.originAirportId !== flight.originAirportId ||
    previousFlight.destinationAirportId !== flight.destinationAirportId
  );
  if (changedRoute) {
    const oldOrigin = makeOperationId(flight.flightId, previousFlight.originAirportId, "departure");
    const oldDestination = makeOperationId(flight.flightId, previousFlight.destinationAirportId, "arrival");
    await Promise.all([deleteDocument(env, "flightOperations", oldOrigin), deleteDocument(env, "flightOperations", oldDestination)]);
  }
  const plans = [
    { airportId: flight.originAirportId, operationType: "departure", estimatedDeparture: flight.scheduledDeparture || null },
    { airportId: flight.destinationAirportId, operationType: "arrival", estimatedArrival: flight.scheduledArrival || null }
  ];
  for (const plan of plans) {
    const id = makeOperationId(flight.flightId, plan.airportId, plan.operationType);
    const existing = await getDocument(env, "flightOperations", id);
    if (existing) continue;
    const operation = {
      operationId: id,
      flightId: flight.flightId,
      airportId: plan.airportId,
      operationType: plan.operationType,
      gateId: "",
      counterIds: [],
      beltId: "",
      estimatedDeparture: plan.estimatedDeparture,
      estimatedArrival: plan.estimatedArrival,
      status: "scheduled",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await saveDocument(env, "flightOperations", id, operation);
  }
}

async function hashStaffPin(pin) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = base64url(saltBytes);
  const iterations = 120000;
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations, hash: "SHA-256" }, material, 256);
  return { pinSalt: salt, pinHash: base64url(new Uint8Array(bits)), pinAlgorithm: "PBKDF2-SHA256", pinIterations: iterations };
}

function checkAllowed(portal, collection, action) {
  const access = ACCESS[portal];
  if (!access) return false;
  return (action === "read" ? access.read : access.write).includes(collection);
}

async function handleRequest({ request, env }) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return json({ error: "Cross-origin request ditolak." }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "allow": "GET, POST, OPTIONS" } });
  if (!env.ADMIN_SHARED_PIN || !env.ADMIN_SESSION_SECRET || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return json({ error: "Konfigurasi server belum lengkap. Tetapkan ADMIN_SHARED_PIN, ADMIN_SESSION_SECRET dan FIREBASE_SERVICE_ACCOUNT_JSON." }, 503);
  }

  if (request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Permintaan tidak sah." }, 400);

    if (body.action === "unlock") {
      if (!["airline", "airport"].includes(body.portal)) return json({ error: "Portal tidak sah." }, 400);
      if (!constantTimeEqual(body.pin || "", env.ADMIN_SHARED_PIN)) return json({ error: "Kod akses tidak betul." }, 401);
      const exp = Math.floor(Date.now() / 1000) + 8 * 60 * 60;
      const token = await signSession({ portal: body.portal, exp }, env.ADMIN_SESSION_SECRET);
      return json({ token, expiresAt: new Date(exp * 1000).toISOString() });
    }

    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const session = await verifySession(token, env.ADMIN_SESSION_SECRET);
    if (!session) return json({ error: "Sesi admin tamat atau tidak sah. Masukkan kod akses semula." }, 401);
    const { portal } = session;

    if (body.action === "save") {
      const { collection, id, data } = body;
      if (!checkAllowed(portal, collection, "write")) return json({ error: "Portal ini tidak dibenarkan mengubah koleksi tersebut." }, 403);
      if (!id || !data || typeof data !== "object") return json({ error: "ID atau data rekod tidak lengkap." }, 400);
      const previous = ["flights", "flightOperations", "staff", "aircraft", "seatMaps"].includes(collection) ? await getDocument(env, collection, id) : null;
      let record = { ...data };
      if (portal === "airport" && collection === "flightOperations") {
        if (!previous) return json({ error: "Flight operation tidak dijumpai." }, 404);
        const allowedFields = ["gateId", "counterIds", "beltId", "estimatedDeparture", "estimatedArrival", "status"];
        record = { ...previous };
        for (const field of allowedFields) if (Object.prototype.hasOwnProperty.call(data, field)) record[field] = data[field];
      }
      if (portal === "airport" && collection === "staff" && previous && data.airportId !== previous.airportId) {
        return json({ error: "Airport ID staf tidak boleh dipindahkan melalui kemas kini ini." }, 400);
      }
      record.updatedAt = new Date().toISOString();
      if (!previous && !record.createdAt) record.createdAt = new Date().toISOString();
      if (collection === "staff") delete record.pinConfigured;
      if (collection === "staff" && record.pin) {
        if (!/^\d{4,8}$/.test(String(record.pin))) return json({ error: "PIN staf mesti mengandungi 4 hingga 8 digit." }, 400);
        const hashed = await hashStaffPin(String(record.pin));
        record.pinHash = hashed.pinHash;
        record.pinSalt = hashed.pinSalt;
        record.pinAlgorithm = hashed.pinAlgorithm;
        record.pinIterations = hashed.pinIterations;
        delete record.pin;
      } else if (collection === "staff") {
        delete record.pin;
        if (previous?.pinHash) {
          record.pinHash = previous.pinHash;
          record.pinSalt = previous.pinSalt;
          record.pinAlgorithm = previous.pinAlgorithm || "SHA-256";
          record.pinIterations = previous.pinIterations || 1;
        }
      }
      if (collection === "flights") {
        if (!record.flightId || !record.flightNumber || !record.aircraftId || !record.originAirportId || !record.destinationAirportId) {
          return json({ error: "Flight ID, Flight Number, aircraft, origin dan destination diperlukan." }, 400);
        }
        if (record.originAirportId === record.destinationAirportId) return json({ error: "Airport asal dan destinasi mesti berbeza." }, 400);
        const departure = new Date(record.scheduledDeparture).getTime();
        const arrival = new Date(record.scheduledArrival).getTime();
        if (!Number.isFinite(departure) || !Number.isFinite(arrival) || arrival <= departure) {
          return json({ error: "Masa ketibaan mesti selepas masa berlepas." }, 400);
        }
      }
      if (collection === "aircraft" && record.seatMapId) {
        const selectedMap = await getDocument(env, "seatMaps", record.seatMapId);
        if (!selectedMap) return json({ error: "Seat map yang dipilih tidak dijumpai." }, 400);
        if (selectedMap.aircraftId && selectedMap.aircraftId !== record.aircraftId) {
          return json({ error: "Seat map ini sudah dipautkan kepada pesawat lain." }, 409);
        }
      }
      if (collection === "seatMaps" && record.aircraftId) {
        const selectedAircraft = await getDocument(env, "aircraft", record.aircraftId);
        if (!selectedAircraft) return json({ error: "Pesawat yang dipilih tidak dijumpai." }, 400);
      }
      await saveDocument(env, collection, id, record);
      if (collection === "aircraft") {
        if (previous?.seatMapId && previous.seatMapId !== record.seatMapId) {
          const oldMap = await getDocument(env, "seatMaps", previous.seatMapId);
          if (oldMap?.aircraftId === record.aircraftId) {
            oldMap.aircraftId = "";
            oldMap.updatedAt = new Date().toISOString();
            await saveDocument(env, "seatMaps", previous.seatMapId, oldMap);
          }
        }
        if (record.seatMapId) {
          const selectedMap = await getDocument(env, "seatMaps", record.seatMapId);
          selectedMap.aircraftId = record.aircraftId;
          selectedMap.updatedAt = new Date().toISOString();
          await saveDocument(env, "seatMaps", record.seatMapId, selectedMap);
        }
      }
      if (collection === "seatMaps" && previous?.aircraftId && previous.aircraftId !== record.aircraftId) {
        const oldAircraft = await getDocument(env, "aircraft", previous.aircraftId);
        if (oldAircraft?.seatMapId === id) {
          oldAircraft.seatMapId = "";
          oldAircraft.updatedAt = new Date().toISOString();
          await saveDocument(env, "aircraft", previous.aircraftId, oldAircraft);
        }
      }
      if (collection === "seatMaps" && record.aircraftId) {
        const selectedAircraft = await getDocument(env, "aircraft", record.aircraftId);
        if (selectedAircraft.seatMapId && selectedAircraft.seatMapId !== id) {
          const oldMap = await getDocument(env, "seatMaps", selectedAircraft.seatMapId);
          if (oldMap?.aircraftId === record.aircraftId) {
            oldMap.aircraftId = "";
            oldMap.updatedAt = new Date().toISOString();
            await saveDocument(env, "seatMaps", selectedAircraft.seatMapId, oldMap);
          }
        }
        selectedAircraft.seatMapId = id;
        selectedAircraft.updatedAt = new Date().toISOString();
        await saveDocument(env, "aircraft", record.aircraftId, selectedAircraft);
      }
      if (collection === "flights") await ensureFlightOperations(env, record, previous);
      return json({ ok: true, id, data: cleanForBrowser(collection, record) });
    }

    if (body.action === "delete") {
      const { collection, id } = body;
      if (!checkAllowed(portal, collection, "write")) return json({ error: "Portal ini tidak dibenarkan memadam rekod koleksi tersebut." }, 403);
      if (!id) return json({ error: "ID rekod diperlukan." }, 400);
      if (collection === "flights") {
        const flight = await getDocument(env, "flights", id);
        if (flight) {
          await Promise.all([
            deleteDocument(env, "flightOperations", makeOperationId(id, flight.originAirportId, "departure")),
            deleteDocument(env, "flightOperations", makeOperationId(id, flight.destinationAirportId, "arrival"))
          ]);
        }
      }
      if (collection === "aircraft") {
        const assignedFlights = await listDocuments(env, "flights", "aircraftId", id);
        if (assignedFlights.length) return json({ error: "Pesawat ini masih ditugaskan kepada penerbangan. Tukar pesawat pada penerbangan tersebut dahulu." }, 409);
        const aircraft = await getDocument(env, "aircraft", id);
        if (aircraft?.seatMapId) {
          const map = await getDocument(env, "seatMaps", aircraft.seatMapId);
          if (map?.aircraftId === id) {
            map.aircraftId = "";
            map.updatedAt = new Date().toISOString();
            await saveDocument(env, "seatMaps", aircraft.seatMapId, map);
          }
        }
      }
      if (collection === "seatMaps") {
        const map = await getDocument(env, "seatMaps", id);
        if (map?.aircraftId) {
          const aircraft = await getDocument(env, "aircraft", map.aircraftId);
          if (aircraft?.seatMapId === id) {
            aircraft.seatMapId = "";
            aircraft.updatedAt = new Date().toISOString();
            await saveDocument(env, "aircraft", map.aircraftId, aircraft);
          }
        }
      }
      await deleteDocument(env, collection, id);
      return json({ ok: true, id });
    }

    return json({ error: "Tindakan tidak dikenali." }, 400);
  }

  if (request.method === "GET") {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const session = await verifySession(token, env.ADMIN_SESSION_SECRET);
    if (!session) return json({ error: "Sesi admin tamat atau tidak sah. Masukkan kod akses semula." }, 401);
    const collection = url.searchParams.get("collection") || "";
    if (!checkAllowed(session.portal, collection, "read")) return json({ error: "Portal ini tidak dibenarkan membaca koleksi tersebut." }, 403);
    const field = url.searchParams.get("field") || "";
    const value = url.searchParams.get("value");
    const rows = await listDocuments(env, collection, field, value === null ? undefined : value);
    return json({ rows });
  }

  return json({ error: "Method tidak disokong." }, 405);
}

export async function onRequest(context) {
  try {
    return await handleRequest(context);
  } catch (error) {
    console.error("Blyns Airlines admin API error:", error?.message || error);
    return json({ error: error?.message || "Operasi server gagal." }, error?.status || 500);
  }
}
