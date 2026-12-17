import { firebaseConfig } from "./firebase-config.js";
import { db } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp,
  setDoc, where, writeBatch
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const cleanId = value => String(value || "").toUpperCase().replace(/[^A-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
const randomId = prefix => `${prefix}_${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const dateTimeLocal = value => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};
const dateLabel = value => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ms-MY", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
};
const money = value => `RM ${Number(value || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const portalKey = document.body.dataset.portal === "airport" ? "airport" : "airline";
const isAirline = portalKey === "airline";
const portalTitle = isAirline ? "Airline Admin" : "Airport Admin";
const ADMIN_SESSION_KEY = "blyns-admin-pin-session-v1";
const ALLOWED_COLLECTIONS = new Set([
  "airports", "terminals", "gates", "counters", "baggageBelts",
  "aircraft", "seatMaps", "flights", "flightOperations", "faresPackages", "staff",
  "bookings", "passengers", "cancellationsRefunds"
]);

const NAV = isAirline ? [
  { group: "AIRLINE CONTROL", items: [
    ["overview", "Overview", "⌂"], ["aircraft", "Fleet & Aircraft", "✈"], ["seatmaps", "Seat Configuration", "▦"],
    ["flights", "Flights & Schedules", "⇄"], ["packages", "Fares & Packages", "◇"],
    ["passengers", "Passenger Management", "♙"], ["refunds", "Refund Requests", "↩"]
  ] }
] : [
  { group: "AIRPORT MANAGEMENT", items: [
    ["overview", "Overview", "⌂"], ["airports", "Airports", "⌖"], ["terminals", "Terminals", "▤"],
    ["gates", "Gates", "▣"], ["counters", "Check-in Counters", "▥"], ["belts", "Baggage Belts", "▱"]
  ] },
  { group: "LOCAL OPERATIONS", items: [
    ["operations", "Flight Operations", "✈"], ["manifest", "Passenger Manifest", "♙"], ["staff", "Airport Staff Records", "♙"]
  ] }
];

const MODULES = {
  aircraft: { title: "Fleet & Aircraft", kicker: "AIRLINE FLEET", description: "Daftar dan urus pesawat yang digunakan dalam penerbangan Blyns Airlines.", collection: "aircraft", add: "Add aircraft" },
  seatmaps: { title: "Seat Configuration", kicker: "AIRCRAFT CABIN", description: "Bina susunan kabin dan definisi tempat duduk untuk dipautkan kepada pesawat.", collection: "seatMaps", add: "Create seat map" },
  flights: { title: "Flights & Schedules", kicker: "FLIGHT MANAGEMENT", description: "Cipta penerbangan, tetapkan laluan, pesawat dan jadual. Airport asal dan destinasi akan menerima operasi tempatan secara automatik.", collection: "flights", add: "Create flight" },
  packages: { title: "Fares & Packages", kicker: "COMMERCIAL CONFIGURATION", description: "Urus tambang, kelas, elaun bagasi, makanan, insurans dan servis yang termasuk.", collection: "faresPackages", add: "Create package" },
  airports: { title: "Airports", kicker: "AIRPORT REGISTRY", description: "Urus daftar lapangan terbang yang menjadi sebahagian daripada rangkaian simulasi Blyns Airlines.", collection: "airports", add: "Add airport" },
  terminals: { title: "Terminals", kicker: "AIRPORT FACILITIES", description: "Daftar terminal dan kaitkannya dengan lapangan terbang yang betul.", collection: "terminals", add: "Add terminal" },
  gates: { title: "Gates", kicker: "AIRPORT FACILITIES", description: "Urus gate dan terminal tempat gate tersebut berada.", collection: "gates", add: "Add gate" },
  counters: { title: "Check-in Counters", kicker: "AIRPORT FACILITIES", description: "Urus kaunter daftar masuk dan jenis perkhidmatannya.", collection: "counters", add: "Add counter" },
  belts: { title: "Baggage Belts", kicker: "AIRPORT FACILITIES", description: "Urus baggage belt untuk operasi ketibaan di lapangan terbang.", collection: "baggageBelts", add: "Add baggage belt" },
  operations: { title: "Flight Operations", kicker: "LOCAL FLIGHT OPERATIONS", description: "Urus gate, kaunter, baggage belt, estimated time dan status tempatan. Maklumat pesawat dan laluan kekal milik Airline Admin.", collection: "flightOperations", add: "" },
  staff: { title: "Airport Staff Records", kicker: "AIRPORT ADMINISTRATION", description: "Cipta dan urus Staff ID, PIN verifier dan status staf. Portal staf ialah fasa berasingan.", collection: "staff", add: "Add staff record" },
  passengers: { title: "Passenger Management", kicker: "AIRLINE PASSENGER CONTROL", description: "Semak rekod penumpang selepas bayaran, tandakan semakan Airline dan lepaskan rekod kepada Airport Admin.", collection: "passengers", add: "" },
  refunds: { title: "Cancellation & Refund Requests", kicker: "AIRLINE CUSTOMER SERVICE", description: "Semak permohonan pembatalan/refund yang dihantar daripada Passenger Website. Semua tindakan adalah simulasi.", collection: "cancellationsRefunds", add: "" },
  manifest: { title: "Passenger Manifest", kicker: "AIRPORT PASSENGER OPERATIONS", description: "Paparan penumpang yang telah dihantar oleh Airline. Check-in belum tersedia dalam modul ini.", collection: "passengers", add: "" }
};

let flightSyncUnsubscribe = null;

let state = {
  page: "overview",
  selectedAirport: sessionStorage.getItem("blyns-active-airport") || "",
  cache: {},
  modal: null,
  toastTimer: null
};

function showToast(message, kind = "") {
  let node = $("#toast");
  if (!node) {
    node = document.createElement("div");
    node.id = "toast";
    node.className = "toast";
    document.body.append(node);
  }
  node.textContent = message;
  node.className = `toast ${kind}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => node?.remove(), 3600);
}

function describeFirebaseError(error, context = "Operasi") {
  console.error(`[Blyns Airlines] ${context}`, error);
  const code = String(error?.code || "");
  if (code === "permission-denied" || code.endsWith("/permission-denied")) {
    return `${context} ditolak oleh Firestore Rules (permission-denied). Untuk fungsi Passenger Website dan Admin penumpang/refund, pastikan Rules Phase 3 v0.5.0 telah diterbitkan di Firebase Console → Firestore Database → Rules → Publish. Pastikan juga dokumen adminAccess/shared wujud dengan field pin bertipe String.`;
  }
  if (code === "failed-precondition" || code.endsWith("/failed-precondition")) {
    return `${context} gagal kerana prasyarat Firestore tidak dipenuhi. Semak mesej Firebase: ${error?.message || code}`;
  }
  return `${context} gagal${code ? ` (${code})` : ""}: ${error?.message || "Ralat tidak diketahui."}`;
}

function assertCollection(collectionName) {
  if (!ALLOWED_COLLECTIONS.has(collectionName)) throw new Error(`Collection ${collectionName} is not enabled in Phase 2.`);
}

function rowFromSnapshot(snapshot) {
  return { ...snapshot.data(), id: snapshot.id };
}

async function queryCollection(collectionName, filter = {}) {
  assertCollection(collectionName);
  const reference = collection(db, collectionName);
  const constraints = [];
  if (filter.field && filter.value !== undefined && filter.value !== "") {
    constraints.push(where(filter.field, "==", filter.value));
  }
  // No artificial record cap: Admin lists every matching document in this small-community system.
  const result = await getDocs(constraints.length ? query(reference, ...constraints) : reference);
  return result.docs.map(rowFromSnapshot);
}

async function getRecord(collectionName, id) {
  assertCollection(collectionName);
  const result = await getDoc(doc(db, collectionName, id));
  return result.exists() ? rowFromSnapshot(result) : null;
}

function cleanFirestoreData(data) {
  const result = { ...data };
  delete result.id;
  return result;
}

// Every Phase 2 collection must be stored under its own primary ID field.
// Do not use relationship fields (for example aircraftId on a flight) as document IDs.
const DOCUMENT_ID_FIELDS = {
  aircraft: "aircraftId", seatmaps: "seatMapId", flights: "flightId", packages: "packageId",
  airports: "airportId", terminals: "terminalId", gates: "gateId", counters: "counterId",
  belts: "beltId", operations: "operationId", staff: "staffId"
};
function documentIdForPage(page, data, record = null) {
  const field = DOCUMENT_ID_FIELDS[page];
  return String((field && (data?.[field] || record?.[field])) || record?.id || "").trim();
}

async function saveFlightWithOperations(id, data, legacyDocumentId = "") {
  const flightRef = doc(db, "flights", id);
  const canonicalSnapshot = await getDoc(flightRef);
  const legacySnapshot = legacyDocumentId && legacyDocumentId !== id
    ? await getDoc(doc(db, "flights", legacyDocumentId)) : null;
  let oldSnapshot = canonicalSnapshot.exists() ? canonicalSnapshot : (legacySnapshot?.exists() ? legacySnapshot : null);
  if (!oldSnapshot) {
    const matching = await getDocs(query(collection(db, "flights"), where("flightId", "==", id)));
    if (!matching.empty) oldSnapshot = matching.docs[0];
  }
  const oldFlight = oldSnapshot ? oldSnapshot.data() : null;
  const flightIdsToFind = [...new Set([id, legacyDocumentId, oldFlight?.flightId].filter(Boolean))];
  const operationRows = await Promise.all(flightIdsToFind.map(value => getDocs(query(collection(db, "flightOperations"), where("flightId", "==", value)))));
  const oldOperationMap = new Map();
  operationRows.forEach(snapshot => snapshot.docs.forEach(item => oldOperationMap.set(item.id, rowFromSnapshot(item))));
  const oldOperations = [...oldOperationMap.values()];
  const desired = [
    { airportId: data.originAirportId, operationType: "departure" },
    { airportId: data.destinationAirportId, operationType: "arrival" }
  ];
  const batch = writeBatch(db);
  batch.set(flightRef, { ...cleanFirestoreData(data), flightId: id }, { merge: true });
  if (legacySnapshot?.exists() && legacyDocumentId !== id) batch.delete(doc(db, "flights", legacyDocumentId));
  if (oldSnapshot && oldSnapshot.id !== id && oldSnapshot.id !== legacyDocumentId) batch.delete(doc(db, "flights", oldSnapshot.id));
  const keptIds = new Set();

  for (const item of desired) {
    const existing = oldOperations.find(row => row.airportId === item.airportId && row.operationType === item.operationType);
    const operationId = existing?.operationId || `${id}__${item.airportId}__${item.operationType}`;
    const initial = {
      operationId,
      flightId: id,
      airportId: item.airportId,
      operationType: item.operationType,
      gateId: "",
      counterIds: [],
      beltId: "",
      status: "scheduled"
    };

    if (item.operationType === "departure") {
      const previousEstimate = existing?.estimatedDeparture;
      const previousSchedule = previousScheduleSafe(oldFlight, "scheduledDeparture");
      initial.estimatedDeparture = existing && previousEstimate && previousEstimate !== previousSchedule
        ? previousEstimate : data.scheduledDeparture;
    } else {
      const previousEstimate = existing?.estimatedArrival;
      const previousSchedule = previousScheduleSafe(oldFlight, "scheduledArrival");
      initial.estimatedArrival = existing && previousEstimate && previousEstimate !== previousSchedule
        ? previousEstimate : data.scheduledArrival;
    }

    if (existing) {
      Object.assign(initial, cleanFirestoreData(existing));
      initial.operationId = operationId;
      initial.flightId = id;
      initial.airportId = item.airportId;
      initial.operationType = item.operationType;
      // Keep Airport-owned gate/counter/belt/local status fields unchanged.
      if (item.operationType === "departure" && (!existing.estimatedDeparture || existing.estimatedDeparture === previousScheduleSafe(oldFlight, "scheduledDeparture"))) {
        initial.estimatedDeparture = data.scheduledDeparture;
      }
      if (item.operationType === "arrival" && (!existing.estimatedArrival || existing.estimatedArrival === previousScheduleSafe(oldFlight, "scheduledArrival"))) {
        initial.estimatedArrival = data.scheduledArrival;
      }
    }

    batch.set(doc(db, "flightOperations", operationId), cleanFirestoreData(initial), { merge: true });
    keptIds.add(operationId);
  }

  for (const oldOperation of oldOperations) {
    const oldId = oldOperation.operationId || oldOperation.id;
    if (oldId && !keptIds.has(oldId)) batch.delete(doc(db, "flightOperations", oldId));
  }
  await batch.commit();
}
function previousScheduleSafe(flight, field) { return flight?.[field] || ""; }

async function findSeatMapDocument(reference) {
  const key = String(reference || "").trim();
  if (!key) return null;
  const direct = await getDoc(doc(db, "seatMaps", key));
  if (direct.exists()) return { id: direct.id, data: direct.data() };
  const matches = await getDocs(query(collection(db, "seatMaps"), where("seatMapId", "==", key)));
  if (!matches.empty) return { id: matches.docs[0].id, data: matches.docs[0].data() };
  return null;
}

async function detachSeatMapFromAircraft(reference, aircraftId, batch) {
  const found = await findSeatMapDocument(reference);
  if (!found) return;
  const mapId = String(found.data.seatMapId || found.id);
  if (found.data.aircraftId && found.data.aircraftId !== aircraftId) return;
  batch.set(doc(db, "seatMaps", mapId), { ...cleanFirestoreData(found.data), seatMapId: mapId, aircraftId: "" }, { merge: true });
  if (found.id !== mapId) batch.delete(doc(db, "seatMaps", found.id));
}

async function saveAircraftWithSeatMap(id, data) {
  const aircraftRef = doc(db, "aircraft", id);
  const oldSnapshot = await getDoc(aircraftRef);
  const oldAircraft = oldSnapshot.exists() ? oldSnapshot.data() : null;
  const batch = writeBatch(db);
  const oldMapId = String(oldAircraft?.seatMapId || "").trim();
  const requestedMapId = String(data.seatMapId || "").trim();
  const requestedMap = requestedMapId ? await findSeatMapDocument(requestedMapId) : null;
  if (requestedMapId && !requestedMap) {
    throw new Error(`Seat map tidak ditemui. Rujukan yang dipilih: ${requestedMapId}. Pastikan rekod seat map telah disimpan.`);
  }
  const canonicalMapId = requestedMap ? String(requestedMap.data.seatMapId || requestedMap.id) : "";
  const oldMap = oldMapId ? await findSeatMapDocument(oldMapId) : null;
  const oldCanonicalMapId = oldMap ? String(oldMap.data.seatMapId || oldMap.id) : oldMapId;

  if (oldCanonicalMapId && oldCanonicalMapId !== canonicalMapId) {
    await detachSeatMapFromAircraft(oldMapId, id, batch);
  }

  if (requestedMap) {
    const mapData = requestedMap.data;
    const seatCount = Array.isArray(mapData.seatDefinitions) ? mapData.seatDefinitions.length : 0;
    if (seatCount > Number(data.capacity || 0)) throw new Error(`Seat map mempunyai ${seatCount} tempat duduk, melebihi kapasiti aircraft (${data.capacity}).`);
    if (mapData.model && data.model && String(mapData.model).trim() !== String(data.model).trim()) {
      throw new Error("Seat map ini dibina untuk model aircraft yang berbeza. Pilih seat map yang sepadan.");
    }

    const previousAircraftId = String(mapData.aircraftId || "").trim();
    if (previousAircraftId && previousAircraftId !== id) {
      const previousAircraftSnapshot = await getDoc(doc(db, "aircraft", previousAircraftId));
      if (previousAircraftSnapshot.exists()) {
        const previousAircraft = previousAircraftSnapshot.data();
        if ([requestedMapId, requestedMap.id, canonicalMapId].includes(String(previousAircraft.seatMapId || ""))) {
          batch.set(doc(db, "aircraft", previousAircraftId), { seatMapId: "" }, { merge: true });
        }
      }
    }

    const normalizedMap = { ...cleanFirestoreData(mapData), seatMapId: canonicalMapId, aircraftId: id };
    batch.set(doc(db, "seatMaps", canonicalMapId), normalizedMap, { merge: true });
    if (requestedMap.id !== canonicalMapId) batch.delete(doc(db, "seatMaps", requestedMap.id));
  }

  batch.set(aircraftRef, { ...cleanFirestoreData(data), aircraftId: id, seatMapId: canonicalMapId }, { merge: true });
  await batch.commit();
}

async function saveSeatMapWithAircraft(id, data, legacyDocumentId = "") {
  const mapId = String(data.seatMapId || id || "").trim();
  if (!mapId) throw new Error("Seat Map ID tidak sah.");
  const newAircraftId = String(data.aircraftId || "").trim();
  if (!newAircraftId) throw new Error("Pilih aircraft sebelum menyimpan seat map.");
  const aircraft = await getRecord("aircraft", newAircraftId);
  if (!aircraft) throw new Error(`Aircraft ${newAircraftId} tidak ditemui dalam koleksi aircraft.`);
  const seatDefinitions = Array.isArray(data.seatDefinitions) ? data.seatDefinitions : [];
  const seatCount = seatDefinitions.length;
  const capacity = Number(aircraft.capacity || 0);
  if (!Number.isInteger(capacity) || capacity <= 0) throw new Error("Kapasiti aircraft mesti nombor bulat yang lebih besar daripada sifar.");
  if (seatCount !== capacity) throw new Error(`Seat map mempunyai ${seatCount} tempat duduk tetapi kapasiti aircraft ${aircraft.registration || newAircraftId} ialah ${capacity}. Laraskan rows/columns supaya jumlah tempat duduk sama dengan kapasiti.`);
  const codes = seatDefinitions.map(seat => String(seat.seatCode || ""));
  if (codes.some(code => !code) || new Set(codes).size !== codes.length) throw new Error("Seat code kosong atau berulang dikesan. Semak bilangan rows dan columns.");
  data.seatMapId = mapId;
  data.aircraftId = newAircraftId;
  data.model = aircraft.model;

  const legacyKey = String(legacyDocumentId || id || "").trim();
  const canonicalRef = doc(db, "seatMaps", mapId);
  let oldSnapshot = await getDoc(canonicalRef);
  if (!oldSnapshot.exists() && legacyKey && legacyKey !== mapId) oldSnapshot = await getDoc(doc(db, "seatMaps", legacyKey));
  if (!oldSnapshot.exists()) {
    const matches = await getDocs(query(collection(db, "seatMaps"), where("seatMapId", "==", mapId)));
    if (!matches.empty) oldSnapshot = matches.docs[0];
  }
  const oldMap = oldSnapshot.exists() ? oldSnapshot.data() : null;
  const batch = writeBatch(db);

  if (oldMap?.aircraftId && oldMap.aircraftId !== newAircraftId) {
    const previousAircraftRef = doc(db, "aircraft", oldMap.aircraftId);
    const previousAircraftSnapshot = await getDoc(previousAircraftRef);
    if (previousAircraftSnapshot.exists()) {
      const previousAircraft = previousAircraftSnapshot.data();
      if ([mapId, oldSnapshot.id].includes(String(previousAircraft.seatMapId || ""))) {
        batch.set(previousAircraftRef, { seatMapId: "" }, { merge: true });
      }
    }
  }

  if (aircraft.seatMapId) {
    const currentAircraftMap = await findSeatMapDocument(aircraft.seatMapId);
    const currentCanonicalMapId = currentAircraftMap ? String(currentAircraftMap.data.seatMapId || currentAircraftMap.id) : String(aircraft.seatMapId);
    if (currentCanonicalMapId !== mapId) await detachSeatMapFromAircraft(aircraft.seatMapId, newAircraftId, batch);
  }

  batch.set(canonicalRef, { ...cleanFirestoreData(data), seatMapId: mapId, aircraftId: newAircraftId }, { merge: true });
  if (oldSnapshot.exists() && oldSnapshot.id !== mapId) batch.delete(doc(db, "seatMaps", oldSnapshot.id));
  if (legacyKey && legacyKey !== mapId && legacyKey !== oldSnapshot.id) {
    const legacy = await getDoc(doc(db, "seatMaps", legacyKey));
    if (legacy.exists()) batch.delete(doc(db, "seatMaps", legacyKey));
  }
  batch.set(doc(db, "aircraft", newAircraftId), { aircraftId: newAircraftId, seatMapId: mapId }, { merge: true });
  await batch.commit();
}

async function saveRecord(collectionName, id, data, legacyDocumentId = "") {
  assertCollection(collectionName);
  if (!id) throw new Error("Dokumen ID tidak sah.");
  if (collectionName === "flights") return saveFlightWithOperations(id, data, legacyDocumentId);
  if (collectionName === "aircraft") return saveAircraftWithSeatMap(id, data);
  if (collectionName === "seatMaps") return saveSeatMapWithAircraft(id, data, legacyDocumentId);
  await setDoc(doc(db, collectionName, id), cleanFirestoreData(data), { merge: true });
}

async function commitDeletes(references) {
  const refs = references.filter(Boolean);
  for (let offset = 0; offset < refs.length; offset += 450) {
    const batch = writeBatch(db);
    refs.slice(offset, offset + 450).forEach(reference => batch.delete(reference));
    await batch.commit();
  }
}

async function updateOperationsForDeletedResources(airportId, { gateIds = [], counterIds = [], beltIds = [] } = {}) {
  const operations = await queryCollection("flightOperations", { field: "airportId", value: airportId });
  const updates = [];
  for (const operation of operations) {
    const patch = {};
    if (gateIds.includes(operation.gateId)) patch.gateId = "";
    if (beltIds.includes(operation.beltId)) patch.beltId = "";
    if (Array.isArray(operation.counterIds) && counterIds.some(id => operation.counterIds.includes(id))) {
      patch.counterIds = operation.counterIds.filter(id => !counterIds.includes(id));
    }
    if (Object.keys(patch).length) updates.push({ ref: doc(db, "flightOperations", operation.id), patch });
  }
  for (let offset = 0; offset < updates.length; offset += 450) {
    const batch = writeBatch(db);
    updates.slice(offset, offset + 450).forEach(item => batch.update(item.ref, item.patch));
    await batch.commit();
  }
  return updates.length;
}
async function removeRecord(collectionName, id) {
  assertCollection(collectionName);
  const docRef = doc(db, collectionName, id);
  const deleteRefs = [docRef];

  if (collectionName === "flights") {
    const operations = await getDocs(query(collection(db, "flightOperations"), where("flightId", "==", id)));
    operations.docs.forEach(row => deleteRefs.push(row.ref));
  }

  if (collectionName === "aircraft") {
    // Airline-owned aircraft deletion also removes its seat map, flights and generated airport operations.
    const [maps, flights] = await Promise.all([
      getDocs(query(collection(db, "seatMaps"), where("aircraftId", "==", id))),
      getDocs(query(collection(db, "flights"), where("aircraftId", "==", id)))
    ]);
    maps.docs.forEach(row => deleteRefs.push(row.ref));
    for (const flight of flights.docs) {
      deleteRefs.push(flight.ref);
      const operations = await getDocs(query(collection(db, "flightOperations"), where("flightId", "==", flight.id)));
      operations.docs.forEach(row => deleteRefs.push(row.ref));
    }
  }

  if (collectionName === "seatMaps") {
    const aircraft = await getDocs(query(collection(db, "aircraft"), where("seatMapId", "==", id)));
    if (!aircraft.empty) {
      const batch = writeBatch(db);
      aircraft.docs.forEach(row => batch.update(row.ref, { seatMapId: "" }));
      await batch.commit();
    }
  }

  if (collectionName === "faresPackages") {
    const flights = await getDocs(query(collection(db, "flights"), where("farePackageIds", "array-contains", id)));
    if (!flights.empty) {
      const batch = writeBatch(db);
      flights.docs.forEach(row => {
        const remaining = (row.data().farePackageIds || []).filter(packageId => packageId !== id);
        batch.update(row.ref, { farePackageIds: remaining });
      });
      await batch.commit();
    }
  }

  if (collectionName === "airports") {
    // Airport Admin cannot delete an airport still used as an origin/destination by an Airline-owned flight.
    const [originFlights, destinationFlights] = await Promise.all([
      getDocs(query(collection(db, "flights"), where("originAirportId", "==", id))),
      getDocs(query(collection(db, "flights"), where("destinationAirportId", "==", id)))
    ]);
    if (!originFlights.empty || !destinationFlights.empty) {
      throw new Error("Airport ini masih digunakan oleh penerbangan. Padam atau pindahkan penerbangan melalui Airline Admin dahulu.");
    }
    const [terminals, gates, counters, belts, operations, staff] = await Promise.all([
      getDocs(query(collection(db, "terminals"), where("airportId", "==", id))),
      getDocs(query(collection(db, "gates"), where("airportId", "==", id))),
      getDocs(query(collection(db, "counters"), where("airportId", "==", id))),
      getDocs(query(collection(db, "baggageBelts"), where("airportId", "==", id))),
      getDocs(query(collection(db, "flightOperations"), where("airportId", "==", id))),
      getDocs(query(collection(db, "staff"), where("airportId", "==", id)))
    ]);
    [terminals, gates, counters, belts, operations, staff].forEach(snapshot => snapshot.docs.forEach(row => deleteRefs.push(row.ref)));
  }

  if (collectionName === "terminals") {
    const [gates, counters, belts] = await Promise.all([
      getDocs(query(collection(db, "gates"), where("terminalId", "==", id))),
      getDocs(query(collection(db, "counters"), where("terminalId", "==", id))),
      getDocs(query(collection(db, "baggageBelts"), where("terminalId", "==", id)))
    ]);
    const airportId = (state.cache.terminals || []).find(row => row.id === id)?.airportId;
    const gateIds = gates.docs.map(row => row.id);
    const counterIds = counters.docs.map(row => row.id);
    const beltIds = belts.docs.map(row => row.id);
    if (airportId) await updateOperationsForDeletedResources(airportId, { gateIds, counterIds, beltIds });
    [gates, counters, belts].forEach(snapshot => snapshot.docs.forEach(row => deleteRefs.push(row.ref)));
  }

  if (["gates", "counters", "baggageBelts"].includes(collectionName)) {
    const resource = state.cache[collectionName]?.find(row => row.id === id);
    if (resource?.airportId) {
      await updateOperationsForDeletedResources(resource.airportId, {
        gateIds: collectionName === "gates" ? [id] : [],
        counterIds: collectionName === "counters" ? [id] : [],
        beltIds: collectionName === "baggageBelts" ? [id] : []
      });
    }
  }

  await commitDeletes(deleteRefs);
}

async function hashStaffPin(pin) {
  if (!/^\d{4,8}$/.test(pin)) throw new Error("Staff PIN mesti mengandungi 4 hingga 8 digit.");
  if (!globalThis.crypto?.subtle) throw new Error("Browser ini tidak menyokong Web Crypto untuk memproses PIN.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 180000, hash: "SHA-256" }, key, 256);
  const toBase64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  return `pbkdf2-sha256$180000$${toBase64(salt)}$${toBase64(bits)}`;
}

function airportOptions(airports) { return airports.map(a => ({ value: a.airportId || a.id, label: `${a.code || a.airportId} · ${a.name}` })); }
function terminalOptions(terminals, airportId) { return terminals.filter(t => !airportId || t.airportId === airportId).map(t => ({ value: t.terminalId || t.id, label: `${t.code} · ${t.name || "Terminal"}` })); }
function selectedAirportId(airports) {
  if (!airports.length) return "";
  if (airports.some(a => (a.airportId || a.id) === state.selectedAirport)) return state.selectedAirport;
  state.selectedAirport = airports[0].airportId || airports[0].id;
  sessionStorage.setItem("blyns-active-airport", state.selectedAirport);
  return state.selectedAirport;
}
async function loadCollections(collections, airportScoped = []) {
  const result = {};
  for (const collectionName of collections) {
    const filter = airportScoped.includes(collectionName) && state.selectedAirport
      ? { field: "airportId", value: state.selectedAirport }
      : {};
    result[collectionName] = await queryCollection(collectionName, filter);
  }
  return result;
}

async function loadRelatedFlights(operations) {
  const ids = new Set((operations || []).map(row => String(row.flightId || "")).filter(Boolean));
  if (!ids.size) return [];
  // Read all small-community flight records once so older records whose document ID
  // was mistakenly keyed by aircraftId can still show their airline status.
  const records = await queryCollection("flights");
  return records.filter(flight => ids.has(String(flight.id || "")) || ids.has(String(flight.flightId || "")) || ids.has(String(flight.aircraftId || "")));
}

async function pageData(page) {
  state.cache = {};
  if (isAirline) {
    const groups = {
      overview: ["airports", "aircraft", "flights", "faresPackages"],
      aircraft: ["aircraft", "seatMaps"],
      seatmaps: ["seatMaps", "aircraft"],
      flights: ["flights", "aircraft", "airports", "faresPackages"],
      packages: ["faresPackages"],
      passengers: ["passengers", "bookings", "flights", "airports"],
      refunds: ["cancellationsRefunds", "bookings", "flights", "passengers"]
    };
    state.cache = await loadCollections(groups[page] || groups.overview);
  } else {
    const airports = await queryCollection("airports", {});
    state.cache.airports = airports;
    if (page === "airports") return state.cache;
    const airportId = selectedAirportId(airports);
    if (!airportId) {
      state.cache = { airports, terminals: [], gates: [], counters: [], baggageBelts: [], flightOperations: [], staff: [], flights: [], passengers: [], bookings: [], cancellationsRefunds: [] };
      return state.cache;
    }
    const scoped = ["terminals", "gates", "counters", "baggageBelts", "flightOperations", "staff"];
    const groups = {
      overview: ["flightOperations", "gates", "counters", "baggageBelts"],
      terminals: ["terminals"],
      gates: ["terminals", "gates"],
      counters: ["terminals", "counters"],
      belts: ["terminals", "baggageBelts"],
      operations: ["flightOperations", "gates", "counters", "baggageBelts", "terminals"],
      manifest: ["passengers", "flights"],
      staff: ["staff"]
    };
    Object.assign(state.cache, await loadCollections(groups[page] || groups.overview, scoped));
    state.selectedAirport = airportId;
    if (["overview", "operations"].includes(page)) {
      state.cache.flights = await loadRelatedFlights(state.cache.flightOperations || []);
    }
    if (page === "manifest") {
      state.cache.flights = await queryCollection("flights");
      const airportKey = state.selectedAirport;
      state.cache.passengers = (state.cache.passengers || []).filter(passenger =>
        passenger.airportHandoffStatus === "sent" &&
        [passenger.originAirportId, passenger.destinationAirportId].includes(airportKey)
      );
    }
  }
  return state.cache;
}

function hasAdminSession() {
  try { return localStorage.getItem(ADMIN_SESSION_KEY) === "unlocked"; }
  catch { return false; }
}

function renderAccess(message = "") {
  const title = isAirline ? "Airline Admin" : "Airport Admin";
  const portalLabel = isAirline ? "AIRLINE CONTROL CENTRE" : "AIRPORT OPERATIONS CENTRE";
  $("#app").innerHTML = `
    <div class="access-screen">
      <section class="access-story">
        <div class="brand"><div class="brand-mark small">B</div><div>Blyns Airlines<div class="brand-sub">Private community workspace</div></div></div>
        <div class="story-copy"><div class="eyebrow">${portalLabel}</div><h1>Welcome to your operations workspace.</h1><p>Ruang pentadbiran persendirian untuk komuniti kecil Blyns. Masukkan PIN bersama untuk membuka portal ini.</p></div>
        <div class="access-foot">Blyns Airlines · Project Blyns · Community simulation</div>
      </section>
      <section class="access-panel">
        <div class="access-card">
          <div class="eyebrow">ADMIN ACCESS</div>
          <h2>Enter access PIN</h2>
          <p>Gunakan PIN Admin yang telah disediakan dalam Firestore. Sesi browser akan kekal sehingga anda log keluar.</p>
          <form id="admin-access-form">
            <div class="field"><label for="admin-pin">Shared Admin PIN</label><input id="admin-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,12}" minlength="4" maxlength="12" autocomplete="off" placeholder="Enter PIN" required autofocus></div>
            <div class="error-line" id="access-error" role="alert">${esc(message)}</div>
            <button class="btn btn-primary btn-block" type="submit">Unlock ${title}</button>
          </form>
          <div class="access-note"><span>ⓘ</span><span>One shared PIN is used by both Admin portals. Browser session stays active until Log out is selected.</span></div>
        </div>
      </section>
    </div>`;

  $("#admin-access-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const pinInput = $("#admin-pin");
    const errorNode = $("#access-error");
    const submit = form.querySelector('button[type="submit"]');
    const enteredPin = String(pinInput.value || "").trim();
    if (!/^\d{4,12}$/.test(enteredPin)) {
      errorNode.textContent = "PIN mesti mengandungi 4 hingga 12 digit.";
      pinInput.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = "Checking PIN…";
    errorNode.textContent = "";
    try {
      const accessSnapshot = await getDoc(doc(db, "adminAccess", "shared"));
      if (!accessSnapshot.exists()) {
        throw new Error('PIN belum disediakan. Cipta dokumen adminAccess/shared dengan medan "pin" (String) dalam Firestore.');
      }
      const accessData = accessSnapshot.data();
      const storedPin = typeof accessData.pin === "string" ? accessData.pin : "";
      if (!storedPin) throw new Error('Medan "pin" dalam adminAccess/shared belum diisi sebagai String.');
      if (enteredPin !== storedPin) throw new Error("PIN tidak tepat. Cuba lagi.");
      localStorage.setItem(ADMIN_SESSION_KEY, "unlocked");
      state.page = "overview";
      await renderWorkspace();
    } catch (error) {
      errorNode.textContent = describeFirebaseError(error, "Semakan PIN Admin");
      pinInput.value = "";
      pinInput.focus();
      submit.disabled = false;
      submit.textContent = `Unlock ${title}`;
    }
  });
}

function logoutAdmin() {
  try { localStorage.removeItem(ADMIN_SESSION_KEY); } catch {}
  stopAirportFlightSync();
  closeModal();
  state.page = "overview";
  renderAccess("Anda telah log keluar.");
}


function startAirportFlightSync() {
  if (isAirline || flightSyncUnsubscribe) return;
  flightSyncUnsubscribe = onSnapshot(collection(db, "flights"), snapshot => {
    state.cache.flights = snapshot.docs.map(rowFromSnapshot);
    if (state.modal || !["overview", "operations"].includes(state.page)) return;
    const content = $("#content");
    if (!content) return;
    content.innerHTML = state.page === "overview" ? overviewPage() : modulePage(state.page);
    wirePageEvents();
  }, error => {
    console.warn("Airport Admin live flight-status sync", error);
    showToast("Live airline status sync unavailable. Use Refresh data.", "error");
  });
}

function stopAirportFlightSync() {
  if (flightSyncUnsubscribe) flightSyncUnsubscribe();
  flightSyncUnsubscribe = null;
}

async function renderWorkspace() {
  const title = isAirline ? "Airline Control Centre" : "Airport Operations Centre";
  const navHtml = NAV.map(group => `<div class="nav-caption">${group.group}</div><div class="nav-list">${group.items.map(([key, label, icon]) => `<button class="nav-item ${state.page === key ? "active" : ""}" data-nav="${key}"><span class="nav-icon">${icon}</span>${label}</button>`).join("")}</div>`).join("");
  $("#app").innerHTML = `
    <div class="workspace">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand"><div class="brand-mark">B</div><div><strong>Blyns Airlines</strong><span>${portalTitle}</span></div></div>
        ${navHtml}
        <div class="sidebar-bottom">
          <div class="system-chip"><span class="status-dot"></span>Cloud Firestore · Direct SDK</div>
          <button class="nav-item" data-action="refresh"><span class="nav-icon">↻</span>Refresh data</button>
          <div class="sidebar-footer">Blyns Airlines · Project Blyns<br>Simulation platform · ${esc(firebaseConfig.projectId)}</div>
        </div>
      </aside>
      <section class="main-area">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:12px"><button class="btn btn-soft btn-sm mobile-menu" data-action="menu">☰</button><div class="crumb">Blyns Airlines <span> / </span> <strong>${portalTitle}</strong></div></div>
          <div class="top-actions"><div class="date-chip">${new Intl.DateTimeFormat("ms-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</div><a class="btn btn-soft btn-sm" href="fids.html" target="_blank" rel="noopener">Open FIDS ↗</a><div class="profile-chip"><div class="avatar">${isAirline ? "AL" : "AP"}</div><div><strong>${portalTitle}</strong><span>Admin workspace</span></div></div><button class="btn btn-ghost btn-sm" data-action="logout">Log out</button></div>
        </header>
        <main class="content" id="content"><div class="status-banner">Memuatkan data operasi…</div></main>
      </section>
    </div>`;
  startAirportFlightSync();
  await renderPage();
}

function heading(kicker, title, description, button = "") {
  return `<div class="page-heading"><div><div class="eyebrow-small">${kicker}</div><h1>${title}</h1><p>${description}</p></div>${button ? `<div class="heading-actions">${button}</div>` : ""}</div>`;
}
function airportPicker() {
  if (isAirline) return "";
  const airports = state.cache.airports || [];
  if (!airports.length) return `<div class="airport-context"><label>Active airport</label><span>No airport registered</span></div>`;
  return `<div class="airport-context"><label>Active airport</label><select id="airport-picker">${airports.map(a => `<option value="${esc(a.airportId || a.id)}" ${(a.airportId || a.id) === state.selectedAirport ? "selected" : ""}>${esc(a.code || a.airportId)} · ${esc(a.name)}</option>`).join("")}</select></div>`;
}
function metric(label, value, foot, icon) {
  return `<div class="metric-card"><div class="metric-top"><span>${label}</span><span class="metric-icon">${icon}</span></div><div class="metric-value">${value}</div><div class="metric-foot">${foot}</div></div>`;
}
function pill(value) {
  const status = String(value || "unknown").toLowerCase().replace(/\s+/g, "-");
  const label = String(value || "Unknown").replace(/-/g, " ");
  return `<span class="pill ${esc(status)}">${esc(label)}</span>`;
}
function overviewPage() {
  const c = state.cache;
  if (isAirline) {
    const aircraft = c.aircraft || [], flights = c.flights || [], packages = c.faresPackages || [], airports = c.airports || [];
    const activeFlights = flights.filter(f => !["cancelled", "completed"].includes(String(f.status).toLowerCase())).length;
    const latest = [...flights].sort((a,b) => String(b.scheduledDeparture || "").localeCompare(String(a.scheduledDeparture || ""))).slice(0,5);
    return `${heading("AIRLINE MANAGEMENT", "Airline overview", "Ringkasan armada, penerbangan dan pakej yang diurus oleh Blyns Airlines.", `<button class="btn btn-primary" data-nav="flights">＋ Create flight</button>`)}
      <div class="metric-grid">${metric("REGISTERED AIRCRAFT", aircraft.length, "Fleet records", "✈")}${metric("ACTIVE FLIGHTS", activeFlights, "Published schedules", "⇄")}${metric("FARE PACKAGES", packages.length, "Commercial products", "◇")}${metric("NETWORK AIRPORTS", airports.length, "Connected airports", "⌖")}</div>
      <div class="surface-grid"><section class="panel"><div class="panel-head"><div><h3>Flight schedule snapshot</h3><p>Latest flight records managed by the airline</p></div><button class="btn btn-soft btn-sm" data-nav="flights">View flights →</button></div><div class="panel-body">${latest.length ? `<div class="table-wrap"><table><thead><tr><th>Flight</th><th>Route</th><th>Departure</th><th>Status</th></tr></thead><tbody>${latest.map(f => `<tr><td><strong>${esc(f.flightNumber)}</strong><span class="table-secondary">${esc(f.flightId)}</span></td><td>${esc(airportCode(f.originAirportId, airports))} → ${esc(airportCode(f.destinationAirportId, airports))}</td><td>${dateLabel(f.scheduledDeparture)}</td><td>${pill(f.status)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("No flights created", "Penerbangan yang dicipta akan dipaparkan di sini.", "✈")}</div></section>
      <section class="panel"><div class="panel-head"><div><h3>Airline workspace</h3><p>Quick access to your main modules</p></div></div><div class="panel-body"><div class="quick-links"><button class="quick-link" data-nav="aircraft"><strong>Fleet & Aircraft</strong><span>Pesawat dan kapasiti</span></button><button class="quick-link" data-nav="seatmaps"><strong>Seat Configuration</strong><span>Susunan kabin</span></button><button class="quick-link" data-nav="flights"><strong>Routes & Flights</strong><span>Route, Flight ID/Number dan jadual</span></button><button class="quick-link" data-nav="packages"><strong>Fares & Packages</strong><span>Tambang dan servis</span></button><button class="quick-link" data-nav="passengers"><strong>Passenger Management</strong><span>Semak penumpang berbayar dan hantar ke Airport</span></button><button class="quick-link" data-nav="refunds"><strong>Refund Requests</strong><span>Semak permohonan dan keputusan simulasi</span></button></div><div class="notice" style="margin-top:14px"><strong>Data authority:</strong> Airline Admin mengawal pesawat, laluan, jadual, tambang dan konfigurasi seat. Tugasan gate/counter/belt kekal di bawah Airport Admin.</div></div></section></div>`;
  }
  const airport = (c.airports || []).find(a => (a.airportId || a.id) === state.selectedAirport);
  if (!airport) return `${heading("AIRPORT MANAGEMENT", "Airport setup", "Daftarkan airport untuk memulakan pengurusan operasi tempatan.", `<button class="btn btn-primary" data-nav="airports">Open Airport Registry →</button>`)}<div class="panel"><div class="panel-body">${emptyState("No airport registered", "Tambah airport pertama melalui Airport Registry. Rekod terminal, gate, counter dan operasi akan diikat kepada airport yang dipilih.", "⌖")}</div></div>`;
  const ops = c.flightOperations || [], gates = c.gates || [], counters = c.counters || [], belts = c.baggageBelts || [];
  const departures = ops.filter(o => o.operationType === "departure").length;
  const arrivals = ops.filter(o => o.operationType === "arrival").length;
  const busy = ops.filter(o => ["boarding", "check-in-open", "delayed"].includes(String(o.status).toLowerCase())).length;
  return `${heading("AIRPORT OPERATIONS", airport?.name || "Airport overview", "Pantau kemudahan dan tugasan operasi tempatan lapangan terbang.", airportPicker())}
    <div class="metric-grid">${metric("DEPARTURE OPERATIONS", departures, "Flights departing from this airport", "↗")}${metric("ARRIVAL OPERATIONS", arrivals, "Flights arriving at this airport", "↙")}${metric("GATES", gates.length, "Registered gate resources", "▣")}${metric("ACTIVE COUNTERS / BELTS", counters.length + belts.length, `${counters.length} counters · ${belts.length} belts`, "▱")}</div>
    <div class="surface-grid"><section class="panel"><div class="panel-head"><div><h3>Local flight operations</h3><p>Operations linked to the selected airport</p></div><button class="btn btn-soft btn-sm" data-nav="operations">View operations →</button></div><div class="panel-body">${ops.length ? `<div class="table-wrap"><table><thead><tr><th>Flight ID</th><th>Type</th><th>Airline status</th><th>Gate</th><th>Local status</th></tr></thead><tbody>${ops.slice(0,6).map(o => `<tr><td><strong>${esc(flightNumber(o.flightId, c.flights))}</strong><span class="table-secondary">${esc(o.flightId)}</span></td><td>${esc(o.operationType)}</td><td>${pill(operationAirlineStatus(o, c.flights))}</td><td>${esc(resourceCode(o.gateId, gates) || "Unassigned")}</td><td>${pill(o.status)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("No flight operations", "Apabila Airline Admin mencipta penerbangan, rekod departure dan arrival akan muncul di sini.", "✈")}</div></section>
    <section class="panel"><div class="panel-head"><div><h3>Airport facilities</h3><p>Manage local terminal resources</p></div></div><div class="panel-body"><div class="quick-links"><button class="quick-link" data-nav="airports"><strong>Airports</strong><span>Airport registry</span></button><button class="quick-link" data-nav="terminals"><strong>Terminals</strong><span>Terminal directory</span></button><button class="quick-link" data-nav="gates"><strong>Gates</strong><span>${gates.length} registered</span></button><button class="quick-link" data-nav="counters"><strong>Check-in Counters</strong><span>${counters.length} registered</span></button><button class="quick-link" data-nav="belts"><strong>Baggage Belts</strong><span>${belts.length} registered</span></button><button class="quick-link" data-nav="staff"><strong>Airport Staff</strong><span>Staff ID records</span></button></div></div></section></div>`;
}
function airportCode(id, airports = state.cache.airports || []) { const found = airports.find(a => (a.airportId || a.id) === id); return found?.code || id || "—"; }
function linkedFlight(id, flights = state.cache.flights || []) {
  return flights.find(f => String(f.flightId || f.id) === String(id) || String(f.id) === String(id))
    || flights.find(f => String(f.aircraftId || "") === String(id))
    || null;
}
function flightNumber(id, flights = state.cache.flights || []) { return linkedFlight(id, flights)?.flightNumber || id || "—"; }
function flightStatus(id, flights = state.cache.flights || []) { return linkedFlight(id, flights)?.status || "not-linked"; }
function operationAirlineStatus(operation, flights = state.cache.flights || []) {
  return flightStatus(operation.flightId, flights) || "unknown";
}
function resourceCode(id, rows = []) { return rows.find(row => row.id === id || row.gateId === id || row.counterId === id || row.beltId === id || row.terminalId === id)?.code || id || ""; }
function emptyState(title, desc, icon = "◇") { return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${title}</strong><span>${desc}</span></div>`; }

function modulePage(page) {
  if (page === "passengers") return `${heading(MODULES.passengers.kicker, MODULES.passengers.title, MODULES.passengers.description)}${airlinePassengerTable(state.cache.passengers || [])}`;
  if (page === "refunds") return `${heading(MODULES.refunds.kicker, MODULES.refunds.title, MODULES.refunds.description)}${refundRequestTable(state.cache.cancellationsRefunds || [])}`;
  if (page === "manifest") return `${heading(MODULES.manifest.kicker, MODULES.manifest.title, MODULES.manifest.description, airportPicker())}${airportManifestTable(state.cache.passengers || [])}`;
  const module = MODULES[page];
  const rows = state.cache[module.collection] || [];
  const addButton = module.add ? `${page === "airports" ? `<button class="btn btn-soft" data-action="seed-airports">Generate starter airports</button>` : ""}<button class="btn btn-primary" data-action="add">＋ ${module.add}</button>` : "";
  const title = heading(module.kicker, module.title, module.description, `${airportPicker()}${addButton}`);
  if (page === "operations") return `${title}${operationTable(rows)}`;
  let table;
  switch (page) {
    case "aircraft": table = aircraftTable(rows); break;
    case "seatmaps": table = seatmapTable(rows); break;
    case "flights": table = flightTable(rows); break;
    case "packages": table = packageTable(rows); break;
    case "airports": table = airportTable(rows); break;
    case "terminals": table = simpleResourceTable(rows, "terminal"); break;
    case "gates": table = simpleResourceTable(rows, "gate"); break;
    case "counters": table = simpleResourceTable(rows, "counter"); break;
    case "belts": table = simpleResourceTable(rows, "belt"); break;
    case "staff": table = staffTable(rows); break;
    default: table = "";
  }
  return `${title}${table}`;
}
function tableShell(rows, placeholder, body, headers, includeActions = true) {
  const headerHtml = headers.map(h => `<th>${h}</th>`).join("");
  const totalColumns = headers.length + (includeActions ? 1 : 0);
  return `<section class="table-panel"><div class="table-toolbar"><input class="toolbar-search" id="table-search" placeholder="Search records…" aria-label="Search records"><span class="table-meta" id="table-count">${rows.length} record${rows.length === 1 ? "" : "s"}</span></div><div class="table-wrap"><table><thead><tr>${headerHtml}${includeActions ? "<th>Actions</th>" : ""}</tr></thead><tbody id="table-body">${body || `<tr><td colspan="${totalColumns}">${emptyState(placeholder, "Gunakan butang di atas untuk menambah rekod baharu.")}</td></tr>`}</tbody></table></div></section>`;
}
function actions(id, canDelete = true) { return `<div class="row-actions"><button class="icon-btn" data-action="edit" data-id="${esc(id)}">Edit</button>${canDelete ? `<button class="icon-btn" data-action="delete" data-id="${esc(id)}">Delete</button>` : ""}</div>`; }
function aircraftTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.registration} ${row.model} ${row.manufacturer}`.toLowerCase())}"><td><strong>${esc(row.registration)}</strong><span class="table-secondary">${esc(row.aircraftId || row.id)}</span></td><td>${esc(row.manufacturer)}<span class="table-secondary">${esc(row.model)}</span></td><td>${Number(row.capacity || 0)}</td><td>${esc(row.seatMapId || "Not assigned")}</td><td>${pill(row.status)}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No aircraft registered", body, ["Registration", "Aircraft", "Capacity", "Seat map", "Status"]);
}
function seatmapTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.seatMapId} ${row.model} ${row.aircraftId}`.toLowerCase())}"><td><strong>${esc(row.seatMapId || row.id)}</strong><span class="table-secondary">${esc(row.model || "Cabin layout")}</span></td><td>${esc(row.aircraftId || "—")}</td><td>${Number(row.cabinLayout?.rows || 0)} rows · ${(row.cabinLayout?.columns || []).length} columns</td><td>${(row.seatDefinitions || []).length} seats</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No seat map created", body, ["Seat map", "Aircraft", "Layout", "Seats"]);
}
function flightTable(rows) {
  const airports = state.cache.airports || [], aircraft = state.cache.aircraft || [];
  const body = rows.map(row => `<tr data-search="${esc(`${row.flightNumber} ${row.flightId} ${row.originAirportId} ${row.destinationAirportId}`.toLowerCase())}"><td><strong>${esc(row.flightNumber)}</strong><span class="table-secondary">${esc(row.flightId || row.id)}</span></td><td><strong>${esc(airportCode(row.originAirportId, airports))} → ${esc(airportCode(row.destinationAirportId, airports))}</strong><span class="table-secondary">${esc(row.originAirportId)} / ${esc(row.destinationAirportId)}</span></td><td>${dateLabel(row.scheduledDeparture)}<span class="table-secondary">Arrival: ${dateLabel(row.scheduledArrival)}</span></td><td>${esc(aircraft.find(a => (a.aircraftId || a.id) === row.aircraftId)?.registration || row.aircraftId || "—")}</td><td>${pill(row.status)}</td><td>${actions(row.id, true)}</td></tr>`).join("");
  return tableShell(rows, "No flights scheduled", body, ["Flight", "Route", "Schedule", "Aircraft", "Status"]);
}
function packageTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.name} ${row.fareClass} ${row.packageId}`.toLowerCase())}"><td><strong>${esc(row.name)}</strong><span class="table-secondary">${esc(row.packageId || row.id)}</span></td><td>${esc(row.fareClass || "—")}</td><td><strong>${money(row.price)}</strong></td><td>${esc(row.baggageAllowance?.checkedKg ?? 0)} kg checked · ${esc(row.baggageAllowance?.cabinKg ?? 0)} kg cabin</td><td>${row.insurance ? pill("Included") : pill("Not included")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No fare package created", body, ["Package", "Fare class", "Price", "Baggage allowance", "Insurance"]);
}
function airportTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.code} ${row.name} ${row.location}`.toLowerCase())}"><td><strong>${esc(row.code || row.airportId)}</strong><span class="table-secondary">${esc(row.airportId || row.id)}</span></td><td><strong>${esc(row.name)}</strong><span class="table-secondary">${esc(row.location)}</span></td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No airport registered", body, ["Airport code", "Airport", "Status"]);
}
function simpleResourceTable(rows, type) {
  const titleField = type === "terminal" ? "name" : "code";
  const body = rows.map(row => `<tr data-search="${esc(`${row.code} ${row.name} ${row.terminalId} ${row.airportId}`.toLowerCase())}"><td><strong>${esc(row.code || row.id)}</strong><span class="table-secondary">${esc(row.name || row.type || "")}</span></td><td>${esc(row.terminalId || "—")}</td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, `No ${type} registered`, body, [type === "terminal" ? "Terminal" : "Resource code", "Terminal reference", "Status"]);
}
function operationTable(rows) {
  const flights = state.cache.flights || [];
  const gates = state.cache.gates || [];
  const counters = state.cache.counters || [];
  const belts = state.cache.baggageBelts || [];
  const body = rows.map(row => {
    const counterLabels = (row.counterIds || []).map(id => resourceCode(id, counters)).filter(Boolean).join(", ") || "—";
    return `<tr data-search="${esc(`${flightNumber(row.flightId, flights)} ${row.operationType} ${row.status} ${operationAirlineStatus(row, flights)}`.toLowerCase())}"><td><strong>${esc(flightNumber(row.flightId, flights))}</strong><span class="table-secondary">${esc(row.flightId)}</span></td><td>${pill(row.operationType)}</td><td>${pill(operationAirlineStatus(row, flights))}</td><td>${esc(resourceCode(row.gateId, gates) || "Not assigned")}</td><td>${esc(counterLabels)}</td><td>${esc(resourceCode(row.beltId, belts) || "Not assigned")}</td><td>${row.operationType === "departure" ? dateLabel(row.estimatedDeparture) : dateLabel(row.estimatedArrival)}</td><td>${pill(row.status)}</td><td>${pill(row.showOnFids === false ? "hidden on FIDS" : "shown on FIDS")}</td><td>${actions(row.id, true)}</td></tr>`;
  }).join("");
  return tableShell(rows, "No flight operations", body, ["Flight", "Operation", "Airline status", "Gate", "Check-in counters", "Baggage belt", "Estimated time", "Local status", "FIDS"]);
}
function staffTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.displayName} ${row.staffId}`.toLowerCase())}"><td><strong>${esc(row.staffId || row.id)}</strong></td><td>${esc(row.displayName)}</td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${row.pinVerifier ? pill("PIN configured") : pill("PIN missing")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No staff records", body, ["Staff ID", "Display name", "Status", "PIN status"]);
}

function linkedBookingForPassenger(passenger) {
  return (state.cache.bookings || []).find(booking => booking.bookingId === passenger.bookingId || booking.PNR === passenger.PNR) || null;
}
function linkedFlightForPassenger(passenger) {
  return linkedFlight(passenger.flightId, state.cache.flights || []) || null;
}
function paidBooking(booking) {
  const status = String(booking?.paymentStatus || booking?.paymentSimulation?.status || "").toLowerCase();
  return ["paid", "simulated-paid"].includes(status) && !["cancellation-approved", "cancelled", "refunded"].includes(String(booking?.bookingStatus || "").toLowerCase());
}
function airlinePassengerTable(rows) {
  const passengers = rows.filter(passenger => paidBooking(linkedBookingForPassenger(passenger)));
  const body = passengers.map(passenger => {
    const booking = linkedBookingForPassenger(passenger);
    const flight = linkedFlightForPassenger(passenger);
    const processing = passenger.airlineProcessingStatus || "pending";
    const handoff = passenger.airportHandoffStatus || "awaiting-airline";
    const bookingStatus = String(booking?.bookingStatus || "").toLowerCase();
    const controls = ["cancellation-requested", "cancellation-approved"].includes(bookingStatus)
      ? pill("refund request pending")
      : handoff === "sent"
        ? pill("sent to airport")
        : processing === "processed"
          ? `<button class="icon-btn" data-action="passenger-send" data-id="${esc(passenger.id)}">Send to Airport</button>`
          : `<button class="icon-btn" data-action="passenger-process" data-id="${esc(passenger.id)}">Mark reviewed</button>`;
    return `<tr data-search="${esc(`${passenger.fullName} ${passenger.surname} ${booking?.PNR || passenger.PNR} ${flight?.flightNumber || passenger.flightNumber} ${passenger.passengerId}`.toLowerCase())}"><td><strong>${esc(`${passenger.fullName || ""} ${passenger.surname || ""}`.trim())}</strong><span class="table-secondary">${esc(passenger.passengerId || passenger.id)}</span></td><td><strong>${esc(booking?.PNR || passenger.PNR || "—")}</strong><span class="table-secondary">${esc(booking?.bookingId || passenger.bookingId || "")}</span></td><td><strong>${esc(flight?.flightNumber || passenger.flightNumber || passenger.flightId || "—")}</strong><span class="table-secondary">${esc(`${passenger.originAirportId || flight?.originAirportId || ""} → ${passenger.destinationAirportId || flight?.destinationAirportId || ""}`)}</span></td><td>${esc(passenger.seat || "—")}</td><td>${pill(processing)}</td><td>${pill(handoff)}</td><td>${controls}</td></tr>`;
  }).join("");
  return tableShell(passengers, "No paid passenger records", body, ["Passenger", "Booking / PNR", "Flight", "Seat", "Airline review", "Airport handoff", "Action"], false);
}
function refundRequestTable(rows) {
  const cases = rows.filter(item => item.requestType === "cancellation-refund" || item.requestedBy === "passenger");
  const bookings = state.cache.bookings || [];
  const body = cases.map(item => {
    const booking = bookings.find(row => row.bookingId === item.bookingId || row.PNR === item.PNR);
    const flight = linkedFlight(item.flightId || booking?.flightId, state.cache.flights || []);
    const status = String(item.status || "requested").toLowerCase();
    let controls = "";
    if (["requested", "pending"].includes(status)) controls = `<button class="icon-btn" data-action="refund-review" data-id="${esc(item.id)}">Review</button> <button class="icon-btn" data-action="refund-approve" data-id="${esc(item.id)}">Approve</button> <button class="icon-btn" data-action="refund-reject" data-id="${esc(item.id)}">Reject</button>`;
    else if (["under-review", "in-review"].includes(status)) controls = `<button class="icon-btn" data-action="refund-approve" data-id="${esc(item.id)}">Approve</button> <button class="icon-btn" data-action="refund-reject" data-id="${esc(item.id)}">Reject</button>`;
    else controls = pill("processed");
    return `<tr data-search="${esc(`${item.caseId} ${item.PNR} ${flight?.flightNumber || ""} ${item.reason} ${status}`.toLowerCase())}"><td><strong>${esc(item.caseId || item.id)}</strong><span class="table-secondary">${dateLabel(item.createdAt)}</span></td><td><strong>${esc(item.PNR || booking?.PNR || "—")}</strong><span class="table-secondary">${esc(booking?.contactName || "Passenger booking")}</span></td><td>${esc(flight?.flightNumber || item.flightId || booking?.flightId || "—")}</td><td>${money(item.simulatedRefundAmount ?? booking?.totals?.total ?? 0)}</td><td>${esc(item.reason || "—")}</td><td>${pill(status)}</td><td>${controls}</td></tr>`;
  }).join("");
  return tableShell(cases, "No refund requests", body, ["Request", "Booking", "Flight", "Simulated amount", "Reason", "Status", "Action"], false);
}
function airportManifestTable(rows) {
  const flights = state.cache.flights || [];
  const airports = state.cache.airports || [];
  const body = rows.map(passenger => {
    const flight = linkedFlight(passenger.flightId, flights);
    const airportId = state.selectedAirport;
    const movement = passenger.originAirportId === airportId ? "departure" : "arrival";
    const airportName = airports.find(a => (a.airportId || a.id) === airportId)?.name || airportId;
    const flightLabel = flight?.flightNumber || passenger.flightNumber || passenger.flightId || "—";
    return `<tr data-search="${esc(`${passenger.fullName} ${passenger.surname} ${passenger.PNR} ${flightLabel} ${passenger.passengerId}`.toLowerCase())}"><td><strong>${esc(`${passenger.fullName || ""} ${passenger.surname || ""}`.trim())}</strong><span class="table-secondary">${esc(passenger.passengerId || passenger.id)}</span></td><td>${esc(passenger.PNR || passenger.bookingId || "—")}</td><td><strong>${esc(flightLabel)}</strong><span class="table-secondary">${esc(`${passenger.originAirportId || ""} → ${passenger.destinationAirportId || ""}`)}</span></td><td>${pill(movement)}</td><td>${esc(passenger.seat || "—")}</td><td>${pill(passenger.checkInStatus || "not-checked-in")}</td><td>${pill("awaiting check-in")}</td></tr>`;
  }).join("");
  const intro = `<div class="notice" style="margin-bottom:14px"><strong>${esc(airports.find(a => (a.airportId || a.id) === state.selectedAirport)?.name || state.selectedAirport)}</strong> · Hanya rekod yang telah dihantar oleh Airline dipaparkan. Fungsi check-in belum diaktifkan.</div>`;
  return `${intro}${tableShell(rows, "No passengers handed over by Airline", body, ["Passenger", "PNR", "Flight", "Movement", "Seat", "Check-in status", "Airport status"], false)}`;
}

async function handlePassengerWorkflow(action, passengerId) {
  try {
    const passengers = state.cache.passengers || [];
    const passenger = passengers.find(row => row.id === passengerId);
    if (!passenger) throw new Error("Passenger record was not found.");
    const booking = (state.cache.bookings || []).find(row => row.bookingId === passenger.bookingId || row.PNR === passenger.PNR);
    if (!booking) throw new Error("The linked booking record could not be found.");
    if (String(booking.bookingStatus || "").toLowerCase() === "cancellation-requested") {
      throw new Error("This booking has an open cancellation/refund request. Review it before handing the passenger to Airport.");
    }
    const bookingPassengers = passengers.filter(row => row.bookingId === passenger.bookingId);
    const batch = writeBatch(db);
    if (action === "passenger-process") {
      batch.set(doc(db, "passengers", passengerId), { airlineProcessingStatus: "processed", airlineProcessedAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
      const allProcessed = bookingPassengers.every(row => row.id === passengerId || row.airlineProcessingStatus === "processed");
      batch.set(doc(db, "bookings", booking.id || booking.PNR), { airlineProcessingStatus: allProcessed ? "processed" : "in-progress", airlineProcessedAt: allProcessed ? serverTimestamp() : null }, { merge: true });
      showToast("Passenger record reviewed by Airline.");
    } else if (action === "passenger-send") {
      if (passenger.airlineProcessingStatus !== "processed") throw new Error("Review the passenger record before sending it to Airport.");
      batch.set(doc(db, "passengers", passengerId), { airportHandoffStatus: "sent", airportSentAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
      const allSent = bookingPassengers.every(row => row.id === passengerId || row.airportHandoffStatus === "sent");
      batch.set(doc(db, "bookings", booking.id || booking.PNR), { airportHandoffStatus: allSent ? "sent" : "in-progress", airportSentAt: allSent ? serverTimestamp() : null }, { merge: true });
      showToast("Passenger record sent to Airport Admin.");
    }
    await batch.commit();
    await renderPage();
  } catch (error) { showToast(describeFirebaseError(error, "Passenger workflow"), "error"); }
}
async function handleRefundWorkflow(action, caseId) {
  try {
    const item = (state.cache.cancellationsRefunds || []).find(row => row.id === caseId);
    if (!item) throw new Error("Refund request was not found.");
    const booking = (state.cache.bookings || []).find(row => row.bookingId === item.bookingId || row.PNR === item.PNR);
    const passengers = (state.cache.passengers || []).filter(row => row.bookingId === item.bookingId);
    const batch = writeBatch(db);
    const casePatch = { reviewedAt: serverTimestamp() };
    if (action === "refund-review") {
      casePatch.status = "under-review";
      batch.set(doc(db, "cancellationsRefunds", caseId), casePatch, { merge: true });
    } else if (action === "refund-approve") {
      Object.assign(casePatch, { status: "approved", processedAt: serverTimestamp(), processedBy: "airline-admin", simulatedRefundStatus: "approved" });
      batch.set(doc(db, "cancellationsRefunds", caseId), casePatch, { merge: true });
      if (booking) batch.set(doc(db, "bookings", booking.id || booking.PNR), { bookingStatus: "cancellation-approved", refundRequestStatus: "approved", refundProcessedAt: serverTimestamp() }, { merge: true });
      passengers.forEach(passenger => batch.set(doc(db, "passengers", passenger.id), { airlineProcessingStatus: "cancelled", airportHandoffStatus: "withdrawn", airportWithdrawnAt: serverTimestamp() }, { merge: true }));
    } else if (action === "refund-reject") {
      const restoredStatus = item.bookingStatusBeforeRequest || "confirmed";
      Object.assign(casePatch, { status: "rejected", processedAt: serverTimestamp(), processedBy: "airline-admin", simulatedRefundStatus: "rejected" });
      batch.set(doc(db, "cancellationsRefunds", caseId), casePatch, { merge: true });
      if (booking) batch.set(doc(db, "bookings", booking.id || booking.PNR), { bookingStatus: restoredStatus, refundRequestStatus: "rejected", refundProcessedAt: serverTimestamp() }, { merge: true });
    }
    await batch.commit();
    showToast(action === "refund-review" ? "Request marked as under review." : action === "refund-approve" ? "Request approved (simulation only)." : "Request rejected.");
    await renderPage();
  } catch (error) { showToast(describeFirebaseError(error, "Refund request"), "error"); }
}

async function renderPage() {
  const content = $("#content");
  if (!content) return;
  content.innerHTML = `<div class="status-banner">Memuatkan data…</div>`;
  try {
    await pageData(state.page);
    content.innerHTML = state.page === "overview" ? overviewPage() : modulePage(state.page);
    wirePageEvents();
  } catch (error) {
    content.innerHTML = `${heading("SYSTEM STATUS", "Data could not be loaded", "Semak sambungan internet, Firebase config dan Firestore Rules yang diterbitkan.")}<div class="panel"><div class="panel-body"><div class="notice">${esc(describeFirebaseError(error, `Baca data ${state.page}`))}</div><button class="btn btn-primary" style="margin-top:14px" data-action="refresh">Try again</button></div></div>`;
    wirePageEvents();
  }
}
function wirePageEvents() {
  const picker = $("#airport-picker");
  picker?.addEventListener("change", async () => {
    state.selectedAirport = picker.value;
    sessionStorage.setItem("blyns-active-airport", state.selectedAirport);
    await renderPage();
  });
  const search = $("#table-search");
  search?.addEventListener("input", () => {
    const term = search.value.trim().toLowerCase();
    let count = 0;
    $$("#table-body tr[data-search]").forEach(row => {
      const visible = row.dataset.search.includes(term);
      row.classList.toggle("hidden", !visible);
      if (visible) count++;
    });
    const counter = $("#table-count");
    if (counter) counter.textContent = `${count} matching record${count === 1 ? "" : "s"}`;
  });
}

function fieldControl(field, value = "") {
  const required = field.required ? "required" : "";
  const full = field.full ? "full" : "";
  const hint = field.hint ? `<div class="form-hint">${field.hint}</div>` : "";
  if (field.type === "checkbox") return `<div class="field ${full}"><label><input type="checkbox" name="${field.name}" ${value ? "checked" : ""} ${required}> ${field.label}</label>${hint}</div>`;
  if (field.type === "select" || field.type === "multi") {
    const values = Array.isArray(value) ? value : (field.type === "multi" ? [] : [value]);
    const options = (field.options || []).map(option => `<option value="${esc(option.value)}" ${values.includes(option.value) ? "selected" : ""}>${esc(option.label)}</option>`).join("");
    return `<div class="field ${full}"><label>${field.label}</label><select name="${field.name}" ${field.type === "multi" ? "multiple size='4'" : ""} ${required}>${field.type === "select" ? `<option value="">Select…</option>` : ""}${options}</select>${hint}</div>`;
  }
  const inputType = field.type || "text";
  let displayValue = value ?? field.default ?? "";
  if (inputType === "datetime-local") displayValue = dateTimeLocal(displayValue);
  return `<div class="field ${full}"><label for="field-${field.name}">${field.label}</label>${inputType === "textarea" ? `<textarea id="field-${field.name}" name="${field.name}" ${required}>${esc(displayValue)}</textarea>` : `<input id="field-${field.name}" name="${field.name}" type="${inputType}" value="${esc(displayValue)}" ${field.min !== undefined ? `min="${field.min}"` : ""} ${field.max !== undefined ? `max="${field.max}"` : ""} ${field.step ? `step="${field.step}"` : ""} ${required}>`}${hint}</div>`;
}
function formFields(page, record = {}) {
  const c = state.cache;
  const airports = c.airports || [];
  const airportId = state.selectedAirport;
  const terms = (c.terminals || []).filter(t => !t.airportId || t.airportId === airportId);
  const commonActive = { name: "active", label: "Active", type: "checkbox", default: true };
  if (page === "aircraft") return [
    { name: "registration", label: "Aircraft registration", required: true, hint: "Contoh: 9M-BYA" },
    { name: "manufacturer", label: "Manufacturer", required: true },
    { name: "model", label: "Aircraft model", required: true },
    { name: "capacity", label: "Passenger capacity", type: "number", min: 1, max: 1000, required: true },
    { name: "seatMapId", label: "Seat map", type: "select", options: (c.seatMaps || []).map(s => ({ value: s.seatMapId || s.id, label: `${s.seatMapId || s.id} · ${s.model || "Seat map"}` })) },
    { name: "status", label: "Aircraft status", type: "select", default: "active", options: ["active", "maintenance", "retired"].map(x => ({ value: x, label: x })) }
  ];
  if (page === "seatmaps") {
    const selectedAircraft = (c.aircraft || []).find(a => (a.aircraftId || a.id) === record.aircraftId) || (c.aircraft || [])[0];
    const capacity = Number(selectedAircraft?.capacity || 180);
    const defaultColumns = defaultSeatColumns(selectedAircraft?.model || "");
    return [
      { name: "aircraftId", label: "Aircraft", type: "select", required: true, default: selectedAircraft ? (selectedAircraft.aircraftId || selectedAircraft.id) : "", options: (c.aircraft || []).map(a => ({ value: a.aircraftId || a.id, label: `${a.registration} · ${a.model} · ${a.capacity} seats` })) },
      { name: "rows", label: "Number of seat rows", type: "number", min: 1, max: 80, required: true, default: record.cabinLayout?.rows || Math.ceil(capacity / defaultColumns.length) },
      { name: "columns", label: "Cabin seat columns", default: (record.cabinLayout?.columns || defaultColumns).join(","), required: true, hint: `Auto layout for ${selectedAircraft?.model || "selected aircraft"}. Edit only to match the actual cabin configuration.` },
      { name: "cabin", label: "Cabin class label", default: record.seatDefinitions?.[0]?.cabin || "Economy", required: true },
      { name: "exitRows", label: "Exit rows", hint: "Nombor baris dipisahkan ruang/koma. Contoh: 12, 13." },
      { name: "extraLegroomRows", label: "Extra-legroom rows", hint: "Nombor baris dipisahkan ruang/koma." },
      { name: "seatFee", label: "Extra-legroom seat fee (MYR)", type: "number", min: 0, step: "0.01", default: 0 }
    ];
  }
  if (page === "flights") return [
    { name: "flightNumber", label: "Flight Number", required: true, hint: "Contoh: BL101" },
    { name: "aircraftId", label: "Assigned aircraft", type: "select", required: true, options: (c.aircraft || []).map(a => ({ value: a.aircraftId || a.id, label: `${a.registration} · ${a.model}` })) },
    { name: "originAirportId", label: "Origin airport", type: "select", required: true, options: airportOptions(airports) },
    { name: "destinationAirportId", label: "Destination airport", type: "select", required: true, options: airportOptions(airports) },
    { name: "scheduledDeparture", label: "Scheduled departure", type: "datetime-local", required: true },
    { name: "scheduledArrival", label: "Scheduled arrival", type: "datetime-local", required: true },
    { name: "status", label: "Flight status", type: "select", default: "scheduled", options: ["scheduled", "delayed", "cancelled", "departed", "arrived", "completed"].map(x => ({ value: x, label: x })) },
    { name: "farePackageIds", label: "Fare packages", type: "multi", full: true, options: (c.faresPackages || []).map(p => ({ value: p.packageId || p.id, label: `${p.name} · ${money(p.price)}` })), hint: "Gunakan Ctrl atau Cmd untuk memilih lebih daripada satu pakej." }
  ];
  if (page === "packages") return [
    { name: "name", label: "Package name", required: true },
    { name: "price", label: "Price (MYR)", type: "number", min: 0, step: "0.01", required: true },
    { name: "fareClass", label: "Fare class", type: "select", required: true, options: ["Economy", "Premium Economy", "Business", "First"].map(x => ({ value: x, label: x })) },
    { name: "allowanceModel", label: "Baggage allowance model", type: "select", default: "individual", options: [{ value: "individual", label: "Per passenger" }, { value: "shared", label: "Shared per booking" }] },
    { name: "checkedKg", label: "Checked baggage (kg)", type: "number", min: 0, max: 100, default: 20 },
    { name: "cabinKg", label: "Cabin baggage (kg)", type: "number", min: 0, max: 30, default: 7 },
    { name: "meals", label: "Meals", full: true, hint: "Pisahkan pilihan dengan koma. Contoh: Water, Light meal" },
    { name: "insurance", label: "Insurance included", type: "checkbox" },
    { name: "includedServices", label: "Included services", type: "textarea", full: true, hint: "Satu servis bagi setiap baris atau pisahkan dengan koma." }
  ];
  if (page === "airports") return [
    { name: "code", label: "Airport code", required: true, hint: "Kod dalaman simulasi, contohnya BIA." },
    { name: "name", label: "Airport name", required: true },
    { name: "location", label: "Location", required: true, full: true },
    commonActive
  ];
  if (["terminals", "gates", "counters", "belts"].includes(page)) {
    const fields = [];
    if (page === "terminals") fields.push({ name: "name", label: "Terminal name", required: true });
    else fields.push({ name: "terminalId", label: "Terminal", type: "select", required: true, options: terminalOptions(terms, airportId) });
    fields.push({ name: "code", label: page === "terminals" ? "Terminal code" : `${page.slice(0, -1).replace(/^./,s=>s.toUpperCase())} code`, required: true });
    if (page === "counters") fields.push({ name: "type", label: "Counter type", type: "select", options: ["check-in", "baggage-drop", "service"].map(x => ({ value: x, label: x })) });
    fields.push(commonActive);
    return fields;
  }
  if (page === "operations") {
    const op = record.operationType;
    const fields = [
      { name: "gateId", label: "Assigned gate", type: "select", options: [{ value: "", label: "Not assigned" }, ...(c.gates || []).filter(g => g.active !== false).map(g => ({ value: g.gateId || g.id, label: `${terms.find(t => (t.terminalId || t.id) === g.terminalId)?.code || "Terminal"} · ${g.code}` }))] },
      { name: "counterIds", label: "Assigned check-in counters", type: "multi", options: (c.counters || []).filter(x => x.active !== false).map(x => ({ value: x.counterId || x.id, label: `${terms.find(t => (t.terminalId || t.id) === x.terminalId)?.code || "Terminal"} · ${x.code}` })) },
      { name: "beltId", label: "Baggage belt", type: "select", options: [{ value: "", label: "Not assigned" }, ...(c.baggageBelts || []).filter(b => b.active !== false).map(b => ({ value: b.beltId || b.id, label: `${terms.find(t => (t.terminalId || t.id) === b.terminalId)?.code || "Terminal"} · ${b.code}` }))] },
      { name: "status", label: "Local operation status", type: "select", options: ["scheduled", "check-in-open", "check-in-closed", "boarding", "final-call", "gate-closed", "gate-change", "departed", "arrived", "delayed", "cancelled", "completed"].map(x => ({ value: x, label: x })) },
      { name: "showOnFids", label: "Show this operation on FIDS", type: "checkbox", default: true, hint: "Jika dimatikan, operasi ini tidak dipaparkan pada Main, Departure atau Arrival FIDS." }
    ];
    if (op === "departure") fields.push({ name: "estimatedDeparture", label: "Estimated departure", type: "datetime-local" });
    if (op === "arrival") fields.push({ name: "estimatedArrival", label: "Estimated arrival", type: "datetime-local" });
    return fields;
  }
  if (page === "staff") return [
    { name: "displayName", label: "Staff display name", required: true },
    { name: "pin", label: record.pinVerifier ? "New PIN (leave blank to keep current)" : "Staff PIN", type: "password", required: !record.pinVerifier, hint: "4 hingga 8 digit. PIN diproses dalam browser sebagai verifier PBKDF2; PIN asal tidak disimpan. Staff Portal dibina dalam Phase 5." },
    commonActive
  ];
  return [];
}
async function buildRecord(page, form, existing = {}) {
  const fd = new FormData(form);
  const raw = Object.fromEntries(fd.entries());
  const result = { ...existing };
  for (const field of formFields(page, existing)) {
    if (field.type === "checkbox") result[field.name] = $(`[name="${field.name}"]`, form).checked;
    else if (field.type === "multi") result[field.name] = [...$(`[name="${field.name}"]`, form).selectedOptions].map(option => option.value);
    else if (field.type === "number") result[field.name] = Number(raw[field.name] || 0);
    else if (field.type === "datetime-local") result[field.name] = raw[field.name] ? new Date(raw[field.name]).toISOString() : "";
    else result[field.name] = raw[field.name] ?? "";
  }

  if (page === "aircraft") {
    result.registration = String(result.registration || "").trim().toUpperCase();
    result.aircraftId = existing.aircraftId || existing.id || `AC_${cleanId(result.registration)}`;
    result.seatMapId = result.seatMapId || "";
  }
  if (page === "seatmaps") {
    const aircraft = (state.cache.aircraft || []).find(item => (item.aircraftId || item.id) === result.aircraftId);
    if (!aircraft) throw new Error("Pilih aircraft yang sah untuk konfigurasi seat map.");
    const rows = Math.max(1, Math.min(80, Number(result.rows || 1)));
    const columns = String(result.columns || "A,B,C,D,E,F").split(",").map(item => item.trim().toUpperCase()).filter(Boolean).slice(0, 12);
    if (!columns.length || new Set(columns).size !== columns.length) throw new Error("Seat columns mesti unik dan dipisahkan dengan koma.");
    const capacity = Number(aircraft.capacity || 0);
    if (!capacity) throw new Error("Aircraft mesti mempunyai kapasiti yang sah.");
    const seatMapId = existing.seatMapId || existing.id || randomId("SM");
    const exitRows = new Set(String(result.exitRows || "").split(/[ ,]+/).map(Number).filter(Number.isFinite));
    const legroomRows = new Set(String(result.extraLegroomRows || "").split(/[ ,]+/).map(Number).filter(Number.isFinite));
    const seatFee = Math.max(0, Number(result.seatFee || 0));
    const definitions = [];
    for (let row = 1; row <= rows && definitions.length < capacity; row++) {
      for (const column of columns) {
        if (definitions.length >= capacity) break;
        const isExit = exitRows.has(row);
        const extraLegroom = legroomRows.has(row);
        definitions.push({
          seatCode: `${row}${column}`, row, column,
          cabin: String(result.cabin || "Economy"),
          type: extraLegroom ? "extra-legroom" : isExit ? "exit-row" : "standard",
          extraLegroom, exitRow: isExit, seatFee: extraLegroom ? seatFee : 0
        });
      }
    }
    if (definitions.length < capacity) throw new Error(`Susunan hanya menghasilkan ${definitions.length} tempat duduk tetapi aircraft mempunyai kapasiti ${capacity}. Tambah baris atau lajur.`);
    result.seatMapId = seatMapId;
    result.model = aircraft.model;
    result.cabinLayout = { rows, columns };
    result.seatDefinitions = definitions;
    delete result.rows; delete result.columns; delete result.cabin;
    delete result.exitRows; delete result.extraLegroomRows; delete result.seatFee;
  }
  if (page === "flights") {
    result.flightId = existing.flightId || existing.id || randomId("FL");
    result.flightNumber = String(result.flightNumber || "").trim().toUpperCase();
    result.farePackageIds = result.farePackageIds || [];
    if (result.originAirportId === result.destinationAirportId) throw new Error("Origin dan destination mesti berbeza.");
    if (new Date(result.scheduledArrival) <= new Date(result.scheduledDeparture)) throw new Error("Scheduled arrival mesti selepas scheduled departure.");
    const aircraft = (state.cache.aircraft || []).find(item => (item.aircraftId || item.id) === result.aircraftId);
    if (!aircraft) throw new Error("Aircraft yang dipilih tidak ditemui.");
    if (aircraft.status !== "active") throw new Error("Aircraft mesti berstatus active untuk penerbangan baharu.");
  }
  if (page === "packages") {
    result.packageId = existing.packageId || existing.id || `PKG_${cleanId(result.name)}`;
    result.price = Math.max(0, Number(result.price || 0));
    result.baggageAllowance = { model: result.allowanceModel || "individual", checkedKg: Number(result.checkedKg || 0), cabinKg: Number(result.cabinKg || 0) };
    result.meals = String(result.meals || "").split(",").map(item => item.trim()).filter(Boolean);
    result.insurance = Boolean(result.insurance);
    result.includedServices = String(result.includedServices || "").split(/[\n,]/).map(item => item.trim()).filter(Boolean);
    delete result.allowanceModel; delete result.checkedKg; delete result.cabinKg;
  }
  if (page === "airports") {
    result.code = cleanId(result.code);
    result.airportId = existing.airportId || existing.id || result.code;
  }
  if (["terminals", "gates", "counters", "belts"].includes(page)) result.airportId = existing.airportId || state.selectedAirport;
  if (page === "terminals") result.terminalId = existing.terminalId || existing.id || `TM_${cleanId(result.airportId)}_${cleanId(result.code)}`;
  if (page === "gates") result.gateId = existing.gateId || existing.id || `GT_${cleanId(result.airportId)}_${cleanId(result.terminalId)}_${cleanId(result.code)}`;
  if (page === "counters") result.counterId = existing.counterId || existing.id || `CT_${cleanId(result.airportId)}_${cleanId(result.terminalId)}_${cleanId(result.code)}`;
  if (page === "belts") result.beltId = existing.beltId || existing.id || `BB_${cleanId(result.airportId)}_${cleanId(result.terminalId)}_${cleanId(result.code)}`;
  if (page === "operations") {
    result.operationId = existing.operationId || existing.id;
    result.counterIds = result.counterIds || [];
    result.airportId = existing.airportId;
    result.flightId = existing.flightId;
    result.operationType = existing.operationType;
  }
  if (page === "staff") {
    result.staffId = existing.staffId || existing.id || `ST_${cleanId(state.selectedAirport)}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    result.airportId = existing.airportId || state.selectedAirport;
    const pin = String(result.pin || "").trim();
    if (pin) result.pinVerifier = await hashStaffPin(pin);
    else if (existing.pinVerifier) result.pinVerifier = existing.pinVerifier;
    else throw new Error("Staff PIN diperlukan untuk rekod baharu.");
    delete result.pin;
    if (!existing.createdAt) result.createdAt = serverTimestamp();
  }
  delete result.id;
  return result;
}

function formValues(page, record) {
  const result = { ...record };
  if (page === "seatmaps") {
    result.rows = record.cabinLayout?.rows || 30;
    result.columns = (record.cabinLayout?.columns || ["A", "B", "C", "D", "E", "F"]).join(",");
    result.cabin = record.seatDefinitions?.[0]?.cabin || "Economy";
    result.exitRows = [...new Set((record.seatDefinitions || []).filter(seat => seat.exitRow).map(seat => seat.row))].join(", ");
    result.extraLegroomRows = [...new Set((record.seatDefinitions || []).filter(seat => seat.extraLegroom).map(seat => seat.row))].join(", ");
    result.seatFee = (record.seatDefinitions || []).find(seat => seat.extraLegroom)?.seatFee || 0;
  }
  if (page === "packages") {
    result.allowanceModel = record.baggageAllowance?.model || "individual";
    result.checkedKg = record.baggageAllowance?.checkedKg ?? 20;
    result.cabinKg = record.baggageAllowance?.cabinKg ?? 7;
    result.meals = (record.meals || []).join(", ");
    result.includedServices = (record.includedServices || []).join("\n");
  }
  return result;
}
function openEditor(page, record = null) {
  const module = MODULES[page];
  const isEdit = Boolean(record);
  const values = formValues(page, record || {});
  const fields = formFields(page, record || {});
  const html = `<div class="modal-backdrop" id="modal-backdrop"><form class="modal" id="record-form"><div class="modal-head"><div><h2>${isEdit ? "Edit" : "Create"} ${module.title.replace(/s$/, "")}</h2><p>Tiada had bilangan rekod. Setiap rekod baharu disimpan secara berasingan.</p></div><button class="modal-close" type="button" data-action="close-modal">×</button></div><div class="modal-body"><div class="form-grid">${fields.map(field => fieldControl(field, values[field.name] ?? field.default)).join("")}</div><div class="modal-error" id="modal-error"></div></div><div class="modal-foot"><button class="btn btn-ghost" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit" value="finish">${isEdit ? "Save changes" : "Create record"}</button>${!isEdit ? `<button class="btn btn-soft" style="order:-1" type="submit" value="another">Create &amp; add another</button>` : ""}</div></form></div>`;
  document.body.insertAdjacentHTML("beforeend", html);
  state.modal = { page, record };
  $("#record-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const errorNode = $("#modal-error");
    errorNode.textContent = "";
    const createAnother = !isEdit && event.submitter?.value === "another";
    const submitButtons = $$('button[type="submit"]', form);
    submitButtons.forEach(button => { button.disabled = true; });
    const activeButton = event.submitter;
    if (activeButton) activeButton.textContent = "Saving…";
    try {
      const recordData = await buildRecord(page, form, values);
      const id = documentIdForPage(page, recordData, record);
      if (!record) {
        const duplicate = await getRecord(module.collection, id);
        if (duplicate) throw new Error("Rekod dengan ID/kod ini sudah wujud. Gunakan kod unik untuk mencipta rekod tambahan.");
      }
      const existingRows = state.cache[module.collection] || [];
      if (!record && existingRows.some(row => row.id === id)) throw new Error("Rekod dengan ID/kod ini sudah wujud.");
      if (page === "flights") {
        const sameNumber = await queryCollection("flights", { field: "flightNumber", value: recordData.flightNumber });
        if (sameNumber.some(row => row.id !== (record?.id || recordData.flightId))) throw new Error("Flight Number ini sudah digunakan.");
      }
      if (page === "airports") {
        const currentAirports = await queryCollection("airports");
        const sameCode = currentAirports.some(row => row.id !== (record?.id || recordData.airportId) && String(row.code).toUpperCase() === String(recordData.code).toUpperCase());
        if (sameCode) throw new Error("Airport code ini sudah digunakan.");
      }
      await saveRecord(module.collection, id, recordData, record?.id || "");
      if (createAnother) {
        form.reset();
        submitButtons.forEach(button => { button.disabled = false; });
        const anotherButton = form.querySelector('button[value="another"]');
        const finishButton = form.querySelector('button[value="finish"]');
        if (anotherButton) anotherButton.textContent = "Create & add another";
        if (finishButton) finishButton.textContent = "Create record";
        showToast("Record created. You can add another one.");
        return;
      }
      closeModal();
      showToast(isEdit ? "Record updated successfully." : "Record created successfully.");
      await renderPage();
    } catch (error) {
      errorNode.textContent = describeFirebaseError(error, `Simpan rekod dalam ${module.collection}`);
      submitButtons.forEach(button => { button.disabled = false; });
      if (activeButton) activeButton.textContent = createAnother ? "Create & add another" : (isEdit ? "Save changes" : "Create record");
    }
  });
}
function closeModal() { $("#modal-backdrop")?.remove(); state.modal = null; }
async function handleDelete(page, id) {
  const row = state.cache[MODULES[page].collection]?.find(item => item.id === id);
  const label = row?.name || row?.code || row?.registration || row?.flightNumber || row?.staffId || id;
  if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
  try {
    await removeRecord(MODULES[page].collection, id);
    showToast("Record deleted.");
    await renderPage();
  } catch (error) { showToast(describeFirebaseError(error, `Padam ${MODULES[page].collection}/${id}`), "error"); }
}

async function seedStarterAirports() {
  const starters = [
    { id: "BIA", airportId: "BIA", code: "BIA", name: "Blyns International Airport", location: "Kota Kinabalu, Sabah, Malaysia", active: true },
    { id: "BCA", airportId: "BCA", code: "BCA", name: "Blyns City Airport", location: "Kuala Lumpur, Malaysia", active: true },
    { id: "BRA", airportId: "BRA", code: "BRA", name: "Blyns Regional Airport", location: "Kuching, Sarawak, Malaysia", active: true }
  ];
  try {
    const existing = await queryCollection("airports");
    const present = new Set(existing.map(row => row.airportId || row.code || row.id));
    const missing = starters.filter(row => !present.has(row.id));
    for (const row of missing) {
      const { id, ...data } = row;
      await saveRecord("airports", id, data);
    }
    if (!state.selectedAirport && starters.length) {
      state.selectedAirport = starters[0].id;
      sessionStorage.setItem("blyns-active-airport", state.selectedAirport);
    }
    showToast(missing.length ? `${missing.length} starter airports created.` : "Starter airports already exist.");
    await renderPage();
  } catch (error) { showToast(describeFirebaseError(error, "Initialize starter airports"), "error"); }
}

function wireGlobalEvents() {
  document.addEventListener("click", async event => {
    const nav = event.target.closest("[data-nav]");
    if (nav) {
      state.page = nav.dataset.nav;
      await renderWorkspace();
      $("#sidebar")?.classList.remove("open");
      return;
    }
    const actionNode = event.target.closest("[data-action]");
    if (!actionNode) return;
    const action = actionNode.dataset.action;
    if (action === "logout") { logoutAdmin(); return; }
    if (action === "refresh") await renderPage();
    if (action === "menu") $("#sidebar")?.classList.toggle("open");
    if (action === "add") openEditor(state.page);
    if (action === "seed-airports") await seedStarterAirports();
    if (["passenger-process", "passenger-send"].includes(action)) { await handlePassengerWorkflow(action, actionNode.dataset.id); return; }
    if (["refund-review", "refund-approve", "refund-reject"].includes(action)) { await handleRefundWorkflow(action, actionNode.dataset.id); return; }
    if (action === "close-modal") closeModal();
    if (action === "edit") {
      const page = state.page;
      const record = (state.cache[MODULES[page].collection] || []).find(row => row.id === actionNode.dataset.id);
      if (record) openEditor(page, record);
    }
    if (action === "delete") await handleDelete(state.page, actionNode.dataset.id);
  });
  document.addEventListener("click", event => {
    if (event.target.id === "modal-backdrop") closeModal();
  });
}

function defaultSeatColumns(model) {
  const normalized = String(model || "").toUpperCase();
  if (/A380/.test(normalized)) return ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K"];
  if (/A330-200|A330-300|A330/.test(normalized)) return ["A", "C", "D", "E", "F", "G", "H", "K"];
  if (/A350|B777|B787|787|777/.test(normalized)) return ["A", "B", "C", "D", "E", "F", "G", "H", "J"];
  if (/A320|A319|A321|B737|737/.test(normalized)) return ["A", "B", "C", "D", "E", "F"];
  return ["A", "B", "C", "D", "E", "F"];
}

async function boot() {
  wireGlobalEvents();
  window.addEventListener("storage", event => {
    if (event.key !== ADMIN_SESSION_KEY) return;
    if (event.newValue === "unlocked" && !$("#sidebar")) {
      state.page = "overview";
      renderWorkspace();
    } else if (event.newValue !== "unlocked" && $("#sidebar")) {
      stopAirportFlightSync();
      closeModal();
      state.page = "overview";
      renderAccess("Sesi Admin telah ditamatkan pada browser lain.");
    }
  });
  if (hasAdminSession()) await renderWorkspace();
  else renderAccess();
}
boot();
