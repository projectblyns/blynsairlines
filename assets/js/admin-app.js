import { firebaseConfig } from "./firebase-config.js";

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
const sessionKey = `blyns-admin-session-${portalKey}`;
const demoKey = `blyns-admin-demo-${portalKey}`;
const API = "/api/admin";

const NAV = isAirline ? [
  { group: "AIRLINE CONTROL", items: [
    ["overview", "Overview", "⌂"], ["aircraft", "Fleet & Aircraft", "✈"], ["seatmaps", "Seat Configuration", "▦"],
    ["flights", "Flights & Schedules", "⇄"], ["packages", "Fares & Packages", "◇"]
  ] }
] : [
  { group: "AIRPORT MANAGEMENT", items: [
    ["overview", "Overview", "⌂"], ["airports", "Airports", "⌖"], ["terminals", "Terminals", "▤"],
    ["gates", "Gates", "▣"], ["counters", "Check-in Counters", "▥"], ["belts", "Baggage Belts", "▱"]
  ] },
  { group: "LOCAL OPERATIONS", items: [["operations", "Flight Operations", "✈"], ["staff", "Airport Staff Records", "♙"]] }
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
  staff: { title: "Airport Staff Records", kicker: "AIRPORT ADMINISTRATION", description: "Cipta dan urus Staff ID, PIN verifier dan status staf. Portal staf ialah fasa berasingan.", collection: "staff", add: "Add staff record" }
};

let state = {
  token: sessionStorage.getItem(sessionKey) || "",
  demo: sessionStorage.getItem(demoKey) === "1",
  page: "overview",
  selectedAirport: sessionStorage.getItem("blyns-active-airport") || "",
  rows: [],
  cache: {},
  modal: null,
  toastTimer: null
};

function demoStore() {
  try { return JSON.parse(localStorage.getItem("blyns-airlines-demo-data") || "{}"); }
  catch { return {}; }
}
function saveDemoStore(data) { localStorage.setItem("blyns-airlines-demo-data", JSON.stringify(data)); }
function demoRows(collection, filterField, filterValue) {
  const data = demoStore();
  let rows = Array.isArray(data[collection]) ? data[collection] : [];
  if (filterField) rows = rows.filter(row => String(row[filterField] ?? "") === String(filterValue ?? ""));
  return rows.map(row => ({ ...row }));
}
function upsertDemo(collection, id, record) {
  const data = demoStore();
  const rows = Array.isArray(data[collection]) ? data[collection] : [];
  const index = rows.findIndex(row => row.id === id);
  const safeRecord = { ...record };
  if (collection === "staff" && safeRecord.pin) { safeRecord.pinConfigured = true; delete safeRecord.pin; }
  const next = { ...safeRecord, id };
  if (index >= 0) rows[index] = next; else rows.push(next);
  data[collection] = rows;
  saveDemoStore(data);
  if (collection === "flights") seedDemoOperations(next);
}
function deleteDemo(collection, id) {
  const data = demoStore();
  data[collection] = (data[collection] || []).filter(row => row.id !== id);
  if (collection === "flights") data.flightOperations = (data.flightOperations || []).filter(row => row.flightId !== id);
  saveDemoStore(data);
}
function seedDemoOperations(flight) {
  const data = demoStore();
  const rows = data.flightOperations || [];
  const plans = [
    { airportId: flight.originAirportId, operationType: "departure", estimatedDeparture: flight.scheduledDeparture || "" },
    { airportId: flight.destinationAirportId, operationType: "arrival", estimatedArrival: flight.scheduledArrival || "" }
  ];
  for (const plan of plans) {
    const id = `${flight.flightId}__${plan.airportId}__${plan.operationType}`;
    if (!rows.some(row => row.id === id)) rows.push({ id, operationId: id, flightId: flight.flightId, airportId: plan.airportId, operationType: plan.operationType, gateId: "", counterIds: [], beltId: "", status: "scheduled", ...plan });
  }
  data.flightOperations = rows;
  saveDemoStore(data);
}
function ensureDemoSeed() {
  const data = demoStore();
  if (data.airports?.length) return;
  data.airports = [
    { id: "BIA", airportId: "BIA", code: "BIA", name: "Blyns International Airport", location: "Kota Kinabalu, Sabah, Malaysia", active: true },
    { id: "BCA", airportId: "BCA", code: "BCA", name: "Blyns City Airport", location: "Kuala Lumpur, Malaysia", active: true },
    { id: "BRA", airportId: "BRA", code: "BRA", name: "Blyns Regional Airport", location: "Kuching, Sarawak, Malaysia", active: true }
  ];
  data.aircraft = [{ id: "AC_9M-BYA", aircraftId: "AC_9M-BYA", registration: "9M-BYA", manufacturer: "Airbus", model: "A320-200", capacity: 180, seatMapId: "SM_A320", status: "active" }];
  const cols = ["A", "B", "C", "D", "E", "F"];
  const seats = [];
  for (let row = 1; row <= 30; row++) for (const col of cols) seats.push({ seatCode: `${row}${col}`, row, column: col, cabin: "Economy", type: "standard", extraLegroom: false, exitRow: [12, 13].includes(row), seatFee: 0 });
  data.seatMaps = [{ id: "SM_A320", seatMapId: "SM_A320", aircraftId: "AC_9M-BYA", model: "A320-200", cabinLayout: { rows: 30, columns: cols }, seatDefinitions: seats }];
  data.faresPackages = [{ id: "PKG_ECONOMY", packageId: "PKG_ECONOMY", name: "Economy Saver", price: 159, fareClass: "Economy", baggageAllowance: { model: "individual", checkedKg: 20, cabinKg: 7 }, meals: ["Water"], insurance: false, includedServices: ["Standard seat"] }];
  data.flights = [{ id: "FL_BL101_DEMO", flightId: "FL_BL101_DEMO", flightNumber: "BL101", aircraftId: "AC_9M-BYA", originAirportId: "BIA", destinationAirportId: "BCA", scheduledDeparture: "2027-01-12T02:00:00.000Z", scheduledArrival: "2027-01-12T05:00:00.000Z", status: "scheduled", farePackageIds: ["PKG_ECONOMY"] }];
  data.terminals = [{ id: "TM_BIA_T1", terminalId: "TM_BIA_T1", airportId: "BIA", name: "Main Terminal", code: "T1", active: true }];
  data.gates = [{ id: "GT_BIA_A01", gateId: "GT_BIA_A01", airportId: "BIA", terminalId: "TM_BIA_T1", code: "A01", active: true }];
  data.counters = [{ id: "CT_BIA_C01", counterId: "CT_BIA_C01", airportId: "BIA", terminalId: "TM_BIA_T1", code: "C01", type: "check-in", active: true }];
  data.baggageBelts = [{ id: "BB_BIA_B01", beltId: "BB_BIA_B01", airportId: "BIA", terminalId: "TM_BIA_T1", code: "B01", active: true }];
  data.staff = [];
  data.flightOperations = [];
  saveDemoStore(data);
  seedDemoOperations(data.flights[0]);
}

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
function showAccess(message = "") {
  state.token = "";
  state.demo = false;
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(demoKey);
  renderAccess(message);
}
function renderAccess(message = "") {
  const storyTitle = isAirline ? "Airline control, connected." : "Airport operations, coordinated.";
  const storyText = isAirline
    ? "Urus fleet, pesawat, laluan, jadual dan pakej penerbangan melalui satu ruang kerja operasi."
    : "Selaraskan terminal, gate, kaunter, baggage belt dan operasi penerbangan tempatan.";
  $("#app").innerHTML = `
    <main class="access-screen">
      <section class="access-story">
        <div class="brand"><div class="brand-mark small">B</div><div><div>Blyns Airlines</div><div class="brand-sub">${portalTitle}</div></div></div>
        <div class="story-copy"><div class="eyebrow">PROJECT BLYNS · OPERATIONS</div><h1>${storyTitle}</h1><p>${storyText}</p></div>
        <div class="access-foot">Blyns Airlines · Simulation platform · Version 0.2</div>
      </section>
      <section class="access-panel">
        <form class="access-card" id="access-form">
          <div class="eyebrow-small">RESTRICTED WORKSPACE</div>
          <h2>Admin access</h2>
          <p>Masukkan kod akses pentadbiran untuk membuka portal ini. Firebase Authentication tidak digunakan.</p>
          <div class="field"><label for="access-pin">Admin access code</label><input id="access-pin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Enter access code" required></div>
          <div class="error-line" id="access-error">${esc(message)}</div>
          <button class="btn btn-primary btn-block" type="submit">Open ${portalTitle} <span>→</span></button>
          <div class="access-note"><span>ⓘ</span><span>Kod akses disahkan di Cloudflare Pages Function. Ia tidak disimpan di dalam fail frontend. Pastikan server secrets telah ditetapkan sebelum deployment.</span></div>
          <div class="divider"></div>
          <button class="btn btn-soft btn-block" type="button" data-action="demo">Explore local demo</button>
          <p class="form-hint" style="margin:10px 0 0;text-align:center">Demo menggunakan data contoh dalam browser ini sahaja.</p>
        </form>
      </section>
    </main>`;
  $("#access-form").addEventListener("submit", unlock);
  $(`[data-action="demo"]`).addEventListener("click", startDemo);
}
async function unlock(event) {
  event.preventDefault();
  const pin = $("#access-pin").value.trim();
  const error = $("#access-error");
  error.textContent = "";
  const button = $("#access-form button[type=submit]");
  button.disabled = true;
  button.textContent = "Verifying access…";
  try {
    const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "unlock", portal: portalKey, pin }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Kod akses tidak berjaya disahkan.");
    state.token = result.token;
    state.demo = false;
    sessionStorage.setItem(sessionKey, state.token);
    sessionStorage.removeItem(demoKey);
    state.page = "overview";
    await renderWorkspace();
  } catch (err) {
    error.textContent = err.message || "Tidak dapat menghubungi server.";
  } finally {
    if (button.isConnected) { button.disabled = false; button.innerHTML = `Open ${portalTitle} <span>→</span>`; }
  }
}
function startDemo() {
  ensureDemoSeed();
  state.demo = true;
  state.token = "";
  sessionStorage.setItem(demoKey, "1");
  sessionStorage.removeItem(sessionKey);
  state.page = "overview";
  renderWorkspace();
}
function logout() {
  state.token = "";
  state.demo = false;
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(demoKey);
  renderAccess();
}

async function apiRequest(collection, filter = {}) {
  if (state.demo) return demoRows(collection, filter.field, filter.value);
  if (!state.token) throw new Error("Sesi admin tiada. Masukkan kod akses semula.");
  const url = new URL(API, location.origin);
  url.searchParams.set("collection", collection);
  if (filter.field) { url.searchParams.set("field", filter.field); url.searchParams.set("value", filter.value); }
  const response = await fetch(url, { headers: { authorization: `Bearer ${state.token}` } });
  const result = await response.json();
  if (response.status === 401) { showAccess(result.error || "Sesi admin tamat."); throw new Error("Sesi admin tamat. Masukkan kod akses semula."); }
  if (!response.ok) throw new Error(result.error || `Gagal membaca ${collection}.`);
  return result.rows || [];
}
async function saveRecord(collection, id, data) {
  if (state.demo) { upsertDemo(collection, id, data); return; }
  const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${state.token}` }, body: JSON.stringify({ action: "save", collection, id, data }) });
  const result = await response.json();
  if (response.status === 401) { showAccess(result.error || "Sesi admin tamat."); throw new Error("Sesi admin tamat."); }
  if (!response.ok) throw new Error(result.error || "Rekod tidak berjaya disimpan.");
}
async function removeRecord(collection, id) {
  if (state.demo) { deleteDemo(collection, id); return; }
  const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${state.token}` }, body: JSON.stringify({ action: "delete", collection, id }) });
  const result = await response.json();
  if (response.status === 401) { showAccess(result.error || "Sesi admin tamat."); throw new Error("Sesi admin tamat."); }
  if (!response.ok) throw new Error(result.error || "Rekod tidak berjaya dipadam.");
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
  for (const collection of collections) {
    const filter = airportScoped.includes(collection) && state.selectedAirport ? { field: "airportId", value: state.selectedAirport } : {};
    result[collection] = await apiRequest(collection, filter);
  }
  return result;
}
async function pageData(page) {
  state.cache = {};
  if (isAirline) {
    const groups = {
      overview: ["airports", "aircraft", "flights", "faresPackages"],
      aircraft: ["aircraft", "seatMaps"],
      seatmaps: ["seatMaps", "aircraft"],
      flights: ["flights", "aircraft", "airports", "faresPackages"],
      packages: ["faresPackages"]
    };
    state.cache = await loadCollections(groups[page] || groups.overview);
  } else {
    let airports = await apiRequest("airports");
    state.cache.airports = airports;
    if (page === "airports") return state.cache;
    const airportId = selectedAirportId(airports);
    const scoped = ["terminals", "gates", "counters", "baggageBelts", "flightOperations", "staff"];
    const groups = {
      overview: ["flightOperations", "gates", "counters", "baggageBelts", "flights"],
      terminals: ["terminals"], gates: ["terminals", "gates"], counters: ["terminals", "counters"],
      belts: ["terminals", "baggageBelts"], operations: ["flightOperations", "flights", "gates", "counters", "baggageBelts", "terminals"],
      staff: ["staff"]
    };
    const list = groups[page] || groups.overview;
    Object.assign(state.cache, await loadCollections(list, scoped));
    state.selectedAirport = airportId;
  }
  return state.cache;
}

async function renderWorkspace() {
  if (!state.demo && !state.token) return renderAccess();
  const title = isAirline ? "Airline Control Centre" : "Airport Operations Centre";
  const navHtml = NAV.map(group => `<div class="nav-caption">${group.group}</div><div class="nav-list">${group.items.map(([key, label, icon]) => `<button class="nav-item ${state.page === key ? "active" : ""}" data-nav="${key}"><span class="nav-icon">${icon}</span>${label}</button>`).join("")}</div>`).join("");
  $("#app").innerHTML = `
    <div class="workspace">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-brand"><div class="brand-mark">B</div><div><strong>Blyns Airlines</strong><span>${portalTitle}</span></div></div>
        ${navHtml}
        <div class="sidebar-bottom">
          <div class="system-chip"><span class="status-dot"></span>${state.demo ? "Local demo data" : "Protected server connection"}</div>
          <button class="nav-item" data-action="refresh"><span class="nav-icon">↻</span>Refresh data</button>
          <button class="nav-item" data-action="logout"><span class="nav-icon">⇥</span>Lock portal</button>
          <div class="sidebar-footer">Blyns Airlines · Project Blyns<br>Simulation platform · ${esc(firebaseConfig.projectId)}</div>
        </div>
      </aside>
      <section class="main-area">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:12px"><button class="btn btn-soft btn-sm mobile-menu" data-action="menu">☰</button><div class="crumb">Blyns Airlines <span> / </span> <strong>${portalTitle}</strong></div></div>
          <div class="top-actions"><div class="date-chip">${new Intl.DateTimeFormat("ms-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</div><div class="profile-chip"><div class="avatar">${isAirline ? "AL" : "AP"}</div><div><strong>${portalTitle}</strong><span>${state.demo ? "Demo workspace" : "Admin workspace"}</span></div></div></div>
        </header>
        <main class="content" id="content"><div class="status-banner">Memuatkan data operasi…</div></main>
      </section>
    </div>`;
  await renderPage();
}

function heading(kicker, title, description, button = "") {
  return `<div class="page-heading"><div><div class="eyebrow-small">${kicker}</div><h1>${title}</h1><p>${description}</p></div>${button ? `<div class="heading-actions">${button}</div>` : ""}</div>`;
}
function airportPicker() {
  if (isAirline) return "";
  const airports = state.cache.airports || [];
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
      <section class="panel"><div class="panel-head"><div><h3>Airline workspace</h3><p>Quick access to your main modules</p></div></div><div class="panel-body"><div class="quick-links"><button class="quick-link" data-nav="aircraft"><strong>Fleet & Aircraft</strong><span>Pesawat dan kapasiti</span></button><button class="quick-link" data-nav="seatmaps"><strong>Seat Configuration</strong><span>Susunan kabin</span></button><button class="quick-link" data-nav="flights"><strong>Flights & Schedules</strong><span>Laluan dan jadual</span></button><button class="quick-link" data-nav="packages"><strong>Fares & Packages</strong><span>Tambang dan servis</span></button></div><div class="notice" style="margin-top:14px"><strong>Data authority:</strong> Airline Admin mengawal pesawat, laluan, jadual, tambang dan konfigurasi seat. Tugasan gate/counter/belt kekal di bawah Airport Admin.</div></div></section></div>`;
  }
  const airport = (c.airports || []).find(a => (a.airportId || a.id) === state.selectedAirport);
  const ops = c.flightOperations || [], gates = c.gates || [], counters = c.counters || [], belts = c.baggageBelts || [];
  const departures = ops.filter(o => o.operationType === "departure").length;
  const arrivals = ops.filter(o => o.operationType === "arrival").length;
  const busy = ops.filter(o => ["boarding", "check-in-open", "delayed"].includes(String(o.status).toLowerCase())).length;
  return `${heading("AIRPORT OPERATIONS", airport?.name || "Airport overview", "Pantau kemudahan dan tugasan operasi tempatan lapangan terbang.", airportPicker())}
    <div class="metric-grid">${metric("DEPARTURE OPERATIONS", departures, "Flights departing from this airport", "↗")}${metric("ARRIVAL OPERATIONS", arrivals, "Flights arriving at this airport", "↙")}${metric("GATES", gates.length, "Registered gate resources", "▣")}${metric("ACTIVE COUNTERS / BELTS", counters.length + belts.length, `${counters.length} counters · ${belts.length} belts`, "▱")}</div>
    <div class="surface-grid"><section class="panel"><div class="panel-head"><div><h3>Local flight operations</h3><p>Operations linked to the selected airport</p></div><button class="btn btn-soft btn-sm" data-nav="operations">View operations →</button></div><div class="panel-body">${ops.length ? `<div class="table-wrap"><table><thead><tr><th>Flight ID</th><th>Type</th><th>Gate</th><th>Status</th></tr></thead><tbody>${ops.slice(0,6).map(o => `<tr><td><strong>${esc(flightNumber(o.flightId, c.flights))}</strong><span class="table-secondary">${esc(o.flightId)}</span></td><td>${esc(o.operationType)}</td><td>${esc(resourceCode(o.gateId, gates) || "Unassigned")}</td><td>${pill(o.status)}</td></tr>`).join("")}</tbody></table></div>` : emptyState("No flight operations", "Apabila Airline Admin mencipta penerbangan, rekod departure dan arrival akan muncul di sini.", "✈")}</div></section>
    <section class="panel"><div class="panel-head"><div><h3>Airport facilities</h3><p>Manage local terminal resources</p></div></div><div class="panel-body"><div class="quick-links"><button class="quick-link" data-nav="airports"><strong>Airports</strong><span>Airport registry</span></button><button class="quick-link" data-nav="terminals"><strong>Terminals</strong><span>Terminal directory</span></button><button class="quick-link" data-nav="gates"><strong>Gates</strong><span>${gates.length} registered</span></button><button class="quick-link" data-nav="counters"><strong>Check-in Counters</strong><span>${counters.length} registered</span></button><button class="quick-link" data-nav="belts"><strong>Baggage Belts</strong><span>${belts.length} registered</span></button><button class="quick-link" data-nav="staff"><strong>Airport Staff</strong><span>Staff ID records</span></button></div></div></section></div>`;
}
function airportCode(id, airports = state.cache.airports || []) { const found = airports.find(a => (a.airportId || a.id) === id); return found?.code || id || "—"; }
function flightNumber(id, flights = state.cache.flights || []) { return flights.find(f => (f.flightId || f.id) === id)?.flightNumber || id || "—"; }
function resourceCode(id, rows = []) { return rows.find(row => row.id === id || row.gateId === id || row.counterId === id || row.beltId === id || row.terminalId === id)?.code || id || ""; }
function emptyState(title, desc, icon = "◇") { return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${title}</strong><span>${desc}</span></div>`; }

function modulePage(page) {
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
function tableShell(rows, placeholder, body, headers) {
  const headerHtml = headers.map(h => `<th>${h}</th>`).join("");
  return `<section class="table-panel"><div class="table-toolbar"><input class="toolbar-search" id="table-search" placeholder="Search records…" aria-label="Search records"><span class="table-meta" id="table-count">${rows.length} record${rows.length === 1 ? "" : "s"}</span></div><div class="table-wrap"><table><thead><tr>${headerHtml}<th>Actions</th></tr></thead><tbody id="table-body">${body || `<tr><td colspan="${headers.length + 1}">${emptyState(placeholder, "Gunakan butang di atas untuk menambah rekod baharu.")}</td></tr>`}</tbody></table></div></section>`;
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
  const body = rows.map(row => `<tr data-search="${esc(`${row.flightNumber} ${row.flightId} ${row.originAirportId} ${row.destinationAirportId}`.toLowerCase())}"><td><strong>${esc(row.flightNumber)}</strong><span class="table-secondary">${esc(row.flightId || row.id)}</span></td><td><strong>${esc(airportCode(row.originAirportId, airports))} → ${esc(airportCode(row.destinationAirportId, airports))}</strong><span class="table-secondary">${esc(row.originAirportId)} / ${esc(row.destinationAirportId)}</span></td><td>${dateLabel(row.scheduledDeparture)}<span class="table-secondary">Arrival: ${dateLabel(row.scheduledArrival)}</span></td><td>${esc(aircraft.find(a => (a.aircraftId || a.id) === row.aircraftId)?.registration || row.aircraftId || "—")}</td><td>${pill(row.status)}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No flights scheduled", body, ["Flight", "Route", "Schedule", "Aircraft", "Status"]);
}
function packageTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.name} ${row.fareClass} ${row.packageId}`.toLowerCase())}"><td><strong>${esc(row.name)}</strong><span class="table-secondary">${esc(row.packageId || row.id)}</span></td><td>${esc(row.fareClass || "—")}</td><td><strong>${money(row.price)}</strong></td><td>${esc(row.baggageAllowance?.checkedKg ?? 0)} kg checked · ${esc(row.baggageAllowance?.cabinKg ?? 0)} kg cabin</td><td>${row.insurance ? pill("Included") : pill("Not included")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No fare package created", body, ["Package", "Fare class", "Price", "Baggage allowance", "Insurance"]);
}
function airportTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.code} ${row.name} ${row.location}`.toLowerCase())}"><td><strong>${esc(row.code || row.airportId)}</strong><span class="table-secondary">${esc(row.airportId || row.id)}</span></td><td><strong>${esc(row.name)}</strong><span class="table-secondary">${esc(row.location)}</span></td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${actions(row.id, false)}</td></tr>`).join("");
  return tableShell(rows, "No airport registered", body, ["Airport code", "Airport", "Status"]);
}
function simpleResourceTable(rows, type) {
  const titleField = type === "terminal" ? "name" : "code";
  const body = rows.map(row => `<tr data-search="${esc(`${row.code} ${row.name} ${row.terminalId} ${row.airportId}`.toLowerCase())}"><td><strong>${esc(row.code || row.id)}</strong><span class="table-secondary">${esc(row.name || row.type || "")}</span></td><td>${esc(row.terminalId || "—")}</td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, `No ${type} registered`, body, [type === "terminal" ? "Terminal" : "Resource code", "Terminal reference", "Status"]);
}
function operationTable(rows) {
  const flights = state.cache.flights || [], gates = state.cache.gates || [];
  const body = rows.map(row => `<tr data-search="${esc(`${flightNumber(row.flightId, flights)} ${row.operationType} ${row.status}`.toLowerCase())}"><td><strong>${esc(flightNumber(row.flightId, flights))}</strong><span class="table-secondary">${esc(row.flightId)}</span></td><td>${pill(row.operationType)}</td><td>${esc(resourceCode(row.gateId, gates) || "Not assigned")}</td><td>${row.operationType === "departure" ? dateLabel(row.estimatedDeparture) : dateLabel(row.estimatedArrival)}</td><td>${pill(row.status)}</td><td>${actions(row.id, false)}</td></tr>`).join("");
  return tableShell(rows, "No flight operations", body, ["Flight", "Operation", "Gate", "Estimated time", "Local status"]);
}
function staffTable(rows) {
  const body = rows.map(row => `<tr data-search="${esc(`${row.displayName} ${row.staffId}`.toLowerCase())}"><td><strong>${esc(row.staffId || row.id)}</strong></td><td>${esc(row.displayName)}</td><td>${pill(row.active === false ? "inactive" : "active")}</td><td>${actions(row.id)}</td></tr>`).join("");
  return tableShell(rows, "No staff records", body, ["Staff ID", "Display name", "Status"]);
}

async function renderPage() {
  const content = $("#content");
  if (!content) return;
  content.innerHTML = `<div class="status-banner">Memuatkan data…</div>`;
  try {
    await pageData(state.page);
    content.innerHTML = state.page === "overview" ? overviewPage() : modulePage(state.page);
    if (state.demo) content.insertAdjacentHTML("afterbegin", `<div class="status-banner"><strong>Local demo mode.</strong> Semua perubahan disimpan dalam browser ini sahaja dan belum dihantar ke Firestore.</div>`);
    wirePageEvents();
  } catch (error) {
    content.innerHTML = `${heading("SYSTEM STATUS", "Data could not be loaded", "Semak sambungan dan konfigurasi backend.")}<div class="panel"><div class="panel-body"><div class="notice">${esc(error.message || "Operasi gagal.")}</div><button class="btn btn-primary" style="margin-top:14px" data-action="refresh">Try again</button></div></div>`;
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
  if (page === "seatmaps") return [
    { name: "aircraftId", label: "Aircraft", type: "select", required: true, options: (c.aircraft || []).map(a => ({ value: a.aircraftId || a.id, label: `${a.registration} · ${a.model}` })) },
    { name: "model", label: "Cabin / aircraft model", required: true },
    { name: "rows", label: "Number of seat rows", type: "number", min: 1, max: 60, required: true, default: record.cabinLayout?.rows || 30 },
    { name: "columns", label: "Seat columns", default: (record.cabinLayout?.columns || ["A", "B", "C", "D", "E", "F"]).join(","), required: true, hint: "Masukkan huruf dipisahkan koma. Contoh: A,B,C,D,E,F" },
    { name: "cabin", label: "Cabin class label", default: "Economy", required: true }
  ];
  if (page === "flights") return [
    { name: "flightNumber", label: "Flight Number", required: true, hint: "Contoh: BL101" },
    { name: "aircraftId", label: "Assigned aircraft", type: "select", required: true, options: (c.aircraft || []).map(a => ({ value: a.aircraftId || a.id, label: `${a.registration} · ${a.model}` })) },
    { name: "originAirportId", label: "Origin airport", type: "select", required: true, options: airportOptions(airports) },
    { name: "destinationAirportId", label: "Destination airport", type: "select", required: true, options: airportOptions(airports) },
    { name: "scheduledDeparture", label: "Scheduled departure", type: "datetime-local", required: true },
    { name: "scheduledArrival", label: "Scheduled arrival", type: "datetime-local", required: true },
    { name: "status", label: "Flight status", type: "select", default: "scheduled", options: ["scheduled", "check-in-open", "boarding", "delayed", "cancelled", "departed", "arrived", "completed"].map(x => ({ value: x, label: x })) },
    { name: "farePackageIds", label: "Fare packages", type: "multi", full: true, options: (c.faresPackages || []).map(p => ({ value: p.packageId || p.id, label: `${p.name} · ${money(p.price)}` })), hint: "Gunakan Ctrl atau Cmd untuk memilih lebih daripada satu pakej." }
  ];
  if (page === "packages") return [
    { name: "name", label: "Package name", required: true },
    { name: "price", label: "Price (MYR)", type: "number", min: 0, step: "0.01", required: true },
    { name: "fareClass", label: "Fare class", type: "select", options: ["Economy", "Premium Economy", "Business", "First"].map(x => ({ value: x, label: x })) },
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
      { name: "gateId", label: "Assigned gate", type: "select", options: [{ value: "", label: "Not assigned" }, ...(c.gates || []).filter(g => g.active !== false).map(g => ({ value: g.gateId || g.id, label: g.code }))] },
      { name: "counterIds", label: "Assigned check-in counters", type: "multi", options: (c.counters || []).filter(x => x.active !== false).map(x => ({ value: x.counterId || x.id, label: x.code })) },
      { name: "beltId", label: "Baggage belt", type: "select", options: [{ value: "", label: "Not assigned" }, ...(c.baggageBelts || []).filter(b => b.active !== false).map(b => ({ value: b.beltId || b.id, label: b.code }))] },
      { name: "status", label: "Local operation status", type: "select", options: ["scheduled", "check-in-open", "boarding", "delayed", "cancelled", "departed", "arrived", "completed"].map(x => ({ value: x, label: x })) }
    ];
    if (op === "departure") fields.push({ name: "estimatedDeparture", label: "Estimated departure", type: "datetime-local" });
    if (op === "arrival") fields.push({ name: "estimatedArrival", label: "Estimated arrival", type: "datetime-local" });
    return fields;
  }
  if (page === "staff") return [
    { name: "displayName", label: "Staff display name", required: true },
    { name: "pin", label: record.pinConfigured ? "New PIN (leave blank to keep current)" : "Staff PIN", type: "password", required: !record.pinConfigured, hint: "4 hingga 8 digit. PIN akan di-hash di server dan tidak disimpan sebagai teks biasa." },
    commonActive
  ];
  return [];
}
function buildRecord(page, form, existing = {}) {
  const fd = new FormData(form);
  const raw = Object.fromEntries(fd.entries());
  const result = { ...existing };
  for (const field of formFields(page, existing)) {
    if (field.type === "checkbox") result[field.name] = $( `[name="${field.name}"]`, form).checked;
    else if (field.type === "multi") result[field.name] = [...$(`[name="${field.name}"]`, form).selectedOptions].map(option => option.value);
    else if (field.type === "number") result[field.name] = Number(raw[field.name] || 0);
    else if (field.type === "datetime-local") result[field.name] = raw[field.name] ? new Date(raw[field.name]).toISOString() : "";
    else result[field.name] = raw[field.name] ?? "";
  }
  if (page === "aircraft") result.aircraftId = existing.aircraftId || existing.id || `AC_${cleanId(result.registration)}`;
  if (page === "seatmaps") {
    const rows = Math.max(1, Math.min(60, Number(result.rows || 1)));
    const columns = String(result.columns || "A,B,C,D,E,F").split(",").map(x => x.trim().toUpperCase()).filter(Boolean).slice(0, 10);
    if (!columns.length) throw new Error("Seat columns diperlukan.");
    result.seatMapId = existing.seatMapId || existing.id || randomId("SM");
    result.cabinLayout = { rows, columns };
    result.seatDefinitions = [];
    for (let row = 1; row <= rows; row++) for (const column of columns) result.seatDefinitions.push({ seatCode: `${row}${column}`, row, column, cabin: result.cabin || "Economy", type: "standard", extraLegroom: false, exitRow: false, seatFee: 0 });
    result.model = result.model || "Unspecified";
    result.aircraftId = result.aircraftId || "";
    delete result.rows; delete result.columns; delete result.cabin;
  }
  if (page === "flights") {
    result.flightId = existing.flightId || existing.id || randomId("FL");
    result.farePackageIds = result.farePackageIds || [];
    if (result.originAirportId === result.destinationAirportId) throw new Error("Origin dan destination mesti berbeza.");
  }
  if (page === "packages") {
    result.packageId = existing.packageId || existing.id || `PKG_${cleanId(result.name)}`;
    result.baggageAllowance = { model: result.allowanceModel || "individual", checkedKg: Number(result.checkedKg || 0), cabinKg: Number(result.cabinKg || 0) };
    result.meals = String(result.meals || "").split(",").map(x => x.trim()).filter(Boolean);
    result.insurance = Boolean(result.insurance);
    result.includedServices = String(result.includedServices || "").split(/[\n,]/).map(x => x.trim()).filter(Boolean);
    delete result.allowanceModel; delete result.checkedKg; delete result.cabinKg;
  }
  if (page === "airports") {
    result.code = cleanId(result.code);
    result.airportId = existing.airportId || existing.id || result.code;
  }
  if (["terminals", "gates", "counters", "belts"].includes(page)) result.airportId = existing.airportId || state.selectedAirport;
  if (page === "terminals") result.terminalId = existing.terminalId || existing.id || `TM_${cleanId(result.airportId)}_${cleanId(result.code)}`;
  if (page === "gates") result.gateId = existing.gateId || existing.id || `GT_${cleanId(result.airportId)}_${cleanId(result.code)}`;
  if (page === "counters") result.counterId = existing.counterId || existing.id || `CT_${cleanId(result.airportId)}_${cleanId(result.code)}`;
  if (page === "belts") result.beltId = existing.beltId || existing.id || `BB_${cleanId(result.airportId)}_${cleanId(result.code)}`;
  if (page === "operations") { result.operationId = existing.operationId || existing.id; result.counterIds = result.counterIds || []; }
  if (page === "staff") {
    result.staffId = existing.staffId || existing.id || `ST_${cleanId(state.selectedAirport)}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    result.airportId = existing.airportId || state.selectedAirport;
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
  const html = `<div class="modal-backdrop" id="modal-backdrop"><form class="modal" id="record-form"><div class="modal-head"><div><h2>${isEdit ? "Edit" : "Create"} ${module.title.replace(/s$/, "")}</h2><p>Changes apply to the shared Blyns Airlines Firestore data.</p></div><button class="modal-close" type="button" data-action="close-modal">×</button></div><div class="modal-body"><div class="form-grid">${fields.map(field => fieldControl(field, values[field.name] ?? field.default)).join("")}</div><div class="modal-error" id="modal-error"></div></div><div class="modal-foot"><button class="btn btn-ghost" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${isEdit ? "Save changes" : "Create record"}</button></div></form></div>`;
  document.body.insertAdjacentHTML("beforeend", html);
  state.modal = { page, record };
  $("#record-form").addEventListener("submit", async event => {
    event.preventDefault();
    const errorNode = $("#modal-error");
    errorNode.textContent = "";
    const submit = $("#record-form button[type=submit]");
    submit.disabled = true;
    submit.textContent = "Saving…";
    try {
      const recordData = buildRecord(page, event.currentTarget, values);
      const id = record?.id || record?.airportId || record?.aircraftId || record?.seatMapId || record?.flightId || record?.packageId || record?.terminalId || record?.gateId || record?.counterId || record?.beltId || record?.operationId || record?.staffId || recordData.id || recordData.airportId || recordData.aircraftId || recordData.seatMapId || recordData.flightId || recordData.packageId || recordData.terminalId || recordData.gateId || recordData.counterId || recordData.beltId || recordData.operationId || recordData.staffId;
      if (!record) {
        const existingRows = state.cache[module.collection] || [];
        if (existingRows.some(row => row.id === id)) throw new Error("Rekod dengan ID/kod ini sudah wujud.");
        if (page === "flights" && existingRows.some(row => String(row.flightNumber).toUpperCase() === String(recordData.flightNumber).toUpperCase())) throw new Error("Flight Number ini sudah digunakan.");
        if (page === "airports" && existingRows.some(row => String(row.code).toUpperCase() === String(recordData.code).toUpperCase())) throw new Error("Airport code ini sudah digunakan.");
      }
      await saveRecord(module.collection, id, recordData);
      closeModal();
      showToast(isEdit ? "Record updated successfully." : "Record created successfully.");
      await renderPage();
    } catch (error) {
      errorNode.textContent = error.message || "Save failed.";
      submit.disabled = false;
      submit.textContent = isEdit ? "Save changes" : "Create record";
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
  } catch (error) { showToast(error.message || "Delete failed.", "error"); }
}

async function seedStarterAirports() {
  const starters = [
    { id: "BIA", airportId: "BIA", code: "BIA", name: "Blyns International Airport", location: "Kota Kinabalu, Sabah, Malaysia", active: true },
    { id: "BCA", airportId: "BCA", code: "BCA", name: "Blyns City Airport", location: "Kuala Lumpur, Malaysia", active: true },
    { id: "BRA", airportId: "BRA", code: "BRA", name: "Blyns Regional Airport", location: "Kuching, Sarawak, Malaysia", active: true }
  ];
  try {
    const existing = await apiRequest("airports");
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
  } catch (error) { showToast(error.message || "Could not initialize airports.", "error"); }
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
    if (action === "logout") logout();
    if (action === "refresh") await renderPage();
    if (action === "menu") $("#sidebar")?.classList.toggle("open");
    if (action === "add") openEditor(state.page);
    if (action === "seed-airports") await seedStarterAirports();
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

async function boot() {
  wireGlobalEvents();
  if (state.demo) { ensureDemoSeed(); await renderWorkspace(); return; }
  if (state.token) { await renderWorkspace(); return; }
  renderAccess();
}
boot();
