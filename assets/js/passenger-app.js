import { db } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc,
  runTransaction, writeBatch, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[ch]));
const money = value => `RM ${Number(value || 0).toLocaleString("en-MY", {minimumFractionDigits:2, maximumFractionDigits:2})}`;
const clean = value => String(value ?? "").trim();
const normal = value => clean(value).toLowerCase().replace(/[_\s]+/g, "-");
const randomPart = length => Array.from(crypto.getRandomValues(new Uint8Array(length)), n => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n % 32]).join("");
const randomId = prefix => `${prefix}_${Date.now().toString(36).toUpperCase()}_${randomPart(5)}`;
const safeId = value => String(value).replace(/[^A-Za-z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 100);
const toDate = value => {
  if (!value) return null;
  if (typeof value?.toDate === "function") return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const toMillis = value => {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  if (typeof value === "number") return value;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};
const formatDate = (value, options = {}) => {
  const date = toDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-MY", {day:"2-digit", month:"short", year:"numeric", ...options}).format(date);
};
const formatTime = value => {
  const date = toDate(value);
  return date ? new Intl.DateTimeFormat("en-MY", {hour:"2-digit", minute:"2-digit", hour12:false}).format(date) : "—";
};
const localDateKey = value => {
  const date = toDate(value);
  if (!date) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth()+1).padStart(2,"0");
  const day = String(date.getDate()).padStart(2,"0");
  return `${year}-${month}-${day}`;
};
const dateInputValue = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const durationLabel = (start, end) => {
  const a = toDate(start), b = toDate(end);
  if (!a || !b || b <= a) return "—";
  const mins = Math.round((b-a)/60000);
  return `${Math.floor(mins/60)}h ${mins%60}m`;
};
const airportIdOf = airport => airport?.airportId || airport?.id || "";
const airportCode = (id, rows = data.airports) => rows.find(a => airportIdOf(a) === id)?.code || id || "—";
const airportName = (id, rows = data.airports) => rows.find(a => airportIdOf(a) === id)?.name || id || "Unknown airport";
const activeAirports = () => data.airports.filter(a => a.active !== false);
const isOpenStatus = status => !["cancelled","canceled","cancel","departed","arrived","completed","closed"].includes(normal(status));
function passengerFlightSnapshot(flight) {
  const departure = toDate(flight?.scheduledDeparture);
  const arrival = toDate(flight?.scheduledArrival);
  return {
    flightNumber:String(flight?.flightNumber || ""),
    originAirportId:String(flight?.originAirportId || ""),
    destinationAirportId:String(flight?.destinationAirportId || ""),
    aircraftId:String(flight?.aircraftId || ""),
    scheduledDeparture:departure ? departure.toISOString() : String(flight?.scheduledDeparture || ""),
    scheduledArrival:arrival ? arrival.toISOString() : String(flight?.scheduledArrival || "")
  };
}
function sameFlightSnapshot(a,b) {
  if (!a || !b) return false;
  return Object.keys(b).every(key => String(a[key] ?? "") === String(b[key] ?? ""));
}
function passengerFlightStatus(flight, operation) {
  const airline = normal(flight?.status || "");
  const local = normal(operation?.status || "");
  if (["cancelled","canceled","cancel","cancellation"].includes(airline) || ["cancelled","canceled","cancel","cancellation"].includes(local)) return "cancelled";
  if (airline === "delayed" || local === "delayed") return "delayed";
  if (["departed","arrived","completed"].includes(airline)) return airline;
  if (["boarding","check-in","check-in-open","gate-change"].includes(local)) return local;
  if (["boarding","check-in","check-in-open"].includes(airline)) return airline;
  return airline || local || "unknown";
}
function resourceCode(id, rows) {
  if (!id) return "";
  return rows.find(row => row.id === id || row.gateId === id || row.counterId === id || row.beltId === id || row.terminalId === id)?.code || id;
}
function departureOperation(flight) {
  const id = flight?.flightId || flight?.id;
  return data.operations.find(operation => operation.flightId === id && operation.operationType === "departure") || null;
}

const data = {airports:[], terminals:[], gates:[], counters:[], baggageBelts:[], flights:[], packages:[], aircraft:[], seatMaps:[], operations:[]};
let state = {
  view:"home", results:[], search:null, booking:null, manage:null,
  toastTimer:null, holdTimer:null, busy:false, flightInfoTab:"departures", flightInfo:null, flightInfoLoading:false
};
const SESSION_KEY = "blyns-passenger-checkout-v1";

function toast(message, kind = "") {
  const node = $("#toast");
  node.textContent = message;
  node.className = `toast show ${kind}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => node.className = "toast", 3600);
}
function setBusy(active, title = "One moment…", message = "Preparing your journey.") {
  state.busy = active;
  $("#busy-title").textContent = title;
  $("#busy-message").textContent = message;
  $("#busy-overlay").hidden = !active;
}
function errorText(error) {
  console.error("[Blyns Airlines Passenger]", error);
  const code = String(error?.code || "");
  if (code.includes("permission-denied")) return "Firestore Rules belum membenarkan koleksi Phase 3. Terbitkan firestore.rules v0.5.0 daripada pakej ini di Firebase Console → Firestore Database → Rules.";
  if (code.includes("unavailable") || code.includes("network")) return "Sambungan ke Firestore tidak tersedia. Semak internet dan cuba semula.";
  return error?.message || "Operasi tidak berjaya. Sila cuba semula.";
}
function safeStatus(value) {
  const status = normal(value || "scheduled");
  const label = status.replace(/-/g," ");
  const cls = status === "delayed" ? "delayed" : status === "cancelled" ? "cancelled" : ["departed","arrived","boarding","check-in-open"].includes(status) ? "" : "neutral";
  return `<span class="status-tag ${cls}">${esc(label)}</span>`;
}

async function loadReferenceData() {
  setBusy(true, "Connecting to Blyns Airlines", "Loading airports and flight information.");
  try {
    const names = ["airports","terminals","gates","counters","baggageBelts","faresPackages","aircraft","seatMaps"];
    const snapshots = await Promise.all(names.map(name => getDocs(collection(db, name))));
    names.forEach((name, index) => {
      const rows = snapshots[index].docs.map(row => ({...row.data(), id:row.id}));
      const key = name === "faresPackages" ? "packages" : name;
      data[key] = rows;
    });
    populateAirports();
    renderInitialAvailability();
  } catch (error) {
    toast(errorText(error), "error");
    $("#origin").innerHTML = '<option value="">Unable to load airports</option>';
    $("#destination").innerHTML = '<option value="">Unable to load airports</option>';
  } finally {
    setBusy(false);
  }
}
function populateAirports() {
  const airports = activeAirports().sort((a,b) => String(a.code||a.name).localeCompare(String(b.code||b.name)));
  const options = airports.map(a => `<option value="${esc(airportIdOf(a))}">${esc(a.code || airportIdOf(a))} — ${esc(a.name)}${a.location ? ` · ${esc(a.location)}` : ""}</option>`).join("");
  $("#origin").innerHTML = `<option value="">Select origin</option>${options}`;
  $("#destination").innerHTML = `<option value="">Select destination</option>${options}`;
  const preferred = airports.find(a => a.code === "BIA") || airports[0];
  const second = airports.find(a => airportIdOf(a) !== airportIdOf(preferred)) || airports[1];
  const flightInfoAirport = $("#flight-info-airport");
  if (flightInfoAirport) {
    flightInfoAirport.innerHTML = airports.map(a => `<option value="${esc(airportIdOf(a))}">${esc(a.code || airportIdOf(a))} — ${esc(a.name || "Airport")}</option>`).join("");
    if (preferred) flightInfoAirport.value = airportIdOf(preferred);
  }
  const flightInfoDate = $("#flight-info-date");
  if (flightInfoDate && !flightInfoDate.value) flightInfoDate.value = dateInputValue(new Date());
  if (preferred) $("#origin").value = airportIdOf(preferred);
  if (second) $("#destination").value = airportIdOf(second);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate()+1);
  $("#departure-date").value = dateInputValue(tomorrow);
  $("#departure-date").min = dateInputValue(new Date());
  $("#origin-hint").textContent = preferred?.location || "Choose your departure airport";
  $("#destination-hint").textContent = second?.location || "Choose your destination";
  $("#origin").addEventListener("change", () => {
    const airport = airports.find(a => airportIdOf(a) === $("#origin").value);
    $("#origin-hint").textContent = airport?.location || "Departure airport";
  });
  $("#destination").addEventListener("change", () => {
    const airport = airports.find(a => airportIdOf(a) === $("#destination").value);
    $("#destination-hint").textContent = airport?.location || "Destination airport";
  });
}
function renderInitialAvailability() {
  if (!activeAirports().length) {
    $("#results-section").hidden = false;
    $("#results-list").innerHTML = emptyState("Airports are not configured yet", "Create active airports in Airport Admin before searching for flights.");
  }
}
function emptyState(title, message) {
  return `<div class="empty-state"><div class="empty-icon">✈</div><strong>${esc(title)}</strong><p>${esc(message)}</p></div>`;
}

async function searchFlights(formData) {
  const origin = clean(formData.get("origin"));
  const destination = clean(formData.get("destination"));
  const date = clean(formData.get("date"));
  const pax = Math.max(1, Math.min(9, Number(formData.get("passengers") || 1)));
  if (!origin || !destination || !date) throw new Error("Choose origin, destination and departure date.");
  if (origin === destination) throw new Error("Origin and destination must be different airports.");
  if (date < dateInputValue(new Date())) throw new Error("Choose today or a future date.");
  state.search = {origin,destination,date,pax};
  setBusy(true,"Finding available flights","Searching schedules for your selected departure airport.");
  try {
    // Scope both reads to the selected airport; no global flight/operation listener or full collection scan.
    const [flightSnapshot,operationSnapshot] = await Promise.all([
      getDocs(query(collection(db,"flights"),where("originAirportId","==",origin))),
      getDocs(query(collection(db,"flightOperations"),where("airportId","==",origin)))
    ]);
    data.flights = flightSnapshot.docs.map(row=>({...row.data(),id:row.id}));
    data.operations = operationSnapshot.docs.map(row=>({...row.data(),id:row.id}));
    const now = Date.now();
    const aircraftById = new Map(data.aircraft.map(a => [a.aircraftId || a.id, a]));
    state.results = data.flights.filter(flight => {
      const departure = toDate(flight.scheduledDeparture);
      if (!departure || departure.getTime() <= now) return false;
      if (flight.originAirportId !== origin || flight.destinationAirportId !== destination) return false;
      if (localDateKey(departure) !== date) return false;
      if (!isOpenStatus(flight.status)) return false;
      const aircraft = aircraftById.get(flight.aircraftId);
      const operation = departureOperation(flight);
      return Boolean(aircraft && aircraft.status === "active" && isOpenStatus(passengerFlightStatus(flight, operation)));
    }).sort((a,b) => new Date(a.scheduledDeparture)-new Date(b.scheduledDeparture));
    renderResults();
  } finally {
    setBusy(false);
  }
}
function packagesForFlight(flight) {
  const ids = Array.isArray(flight.farePackageIds) ? flight.farePackageIds : [];
  return ids.map(id => data.packages.find(p => (p.packageId || p.id) === id)).filter(Boolean);
}
function renderResults() {
  const {origin,destination,date,pax} = state.search;
  $("#results-section").hidden = false;
  $("#results-heading").textContent = `${airportCode(origin)} to ${airportCode(destination)}`;
  $("#results-subtitle").textContent = `${formatDate(`${date}T12:00:00`)} · ${pax} ${pax === 1 ? "passenger" : "passengers"} · One-way journey`;
  $("#result-count").textContent = `${state.results.length} ${state.results.length === 1 ? "flight" : "flights"}`;
  if (!state.results.length) {
    $("#results-list").innerHTML = emptyState("No flights found for this journey", "Try another travel date or route. Only active flights with published fare packages can be booked.");
  } else {
    $("#results-list").innerHTML = state.results.map(flight => {
      const packages = packagesForFlight(flight);
      const lowest = packages.length ? Math.min(...packages.map(p => Number(p.price||0))) : null;
      const from = airportCode(flight.originAirportId), to = airportCode(flight.destinationAirportId);
      const duration = durationLabel(flight.scheduledDeparture, flight.scheduledArrival);
      const localOp = departureOperation(flight);
      const status = passengerFlightStatus(flight, localOp);
      const canBook = packages.length > 0;
      const scheduledTime = formatTime(flight.scheduledDeparture);
      const estimatedTime = localOp?.estimatedDeparture ? formatTime(localOp.estimatedDeparture) : "";
      const departureTime = estimatedTime || scheduledTime;
      const gate = resourceCode(localOp?.gateId, data.gates);
      const counter = (localOp?.counterIds || []).map(id => resourceCode(id, data.counters)).filter(Boolean).join(", ");
      return `<article class="flight-card fade-in">
        <div class="flight-brandline"><span class="flight-logo">✈</span><div><strong>${esc(flight.flightNumber || flight.flightId || flight.id)}</strong><small>Blyns Airlines · ${esc(duration)}</small></div></div>
        <div class="flight-route"><div><strong>${esc(departureTime)}</strong><small>${esc(from)} · ${esc(airportName(flight.originAirportId))}${estimatedTime && estimatedTime!==scheduledTime?` · Est. (was ${esc(scheduledTime)})`:""}</small></div><span class="route-line"></span><div><strong>${esc(formatTime(flight.scheduledArrival))}</strong><small>${esc(to)} · ${esc(airportName(flight.destinationAirportId))}</small></div></div>
        <div class="flight-detail"><strong>${esc(formatDate(flight.scheduledDeparture))}</strong><small>${esc(status.replace(/-/g," "))} · Local time</small>${safeStatus(status)}${gate||counter?`<small class="flight-ops-note">${gate?`Gate ${esc(gate)}`:""}${gate&&counter?" · ":""}${counter?`Check-in ${esc(counter)}`:""}</small>`:""}</div>
        <div class="flight-price"><strong>${lowest === null ? "—" : money(lowest)}</strong><small>from / passenger</small></div>
        <button class="btn ${canBook ? "btn-primary" : "btn-outline"}" data-book-flight="${esc(flight.flightId || flight.id)}" ${canBook ? "" : "disabled title=No fare package is attached"}>${canBook ? "Select flight →" : "Unavailable"}</button>
      </article>`;
    }).join("");
  }
  $("#results-section").scrollIntoView({behavior:"smooth",block:"start"});
}

function operationForAirportFlight(flight, operationType, airportId, operations = []) {
  const flightId = flight?.flightId || flight?.id;
  return operations.find(operation => operation.flightId === flightId && operation.airportId === airportId && operation.operationType === operationType) || null;
}
function operationTerminalLabel(operation) {
  if (!operation) return "";
  const resourceIds = [operation.gateId, ...(operation.counterIds || []), operation.beltId].filter(Boolean);
  const terminalIds = resourceIds.map(id => {
    const resource = [...data.gates, ...data.counters, ...data.baggageBelts].find(row => row.id === id || row.gateId === id || row.counterId === id || row.beltId === id);
    return resource?.terminalId || "";
  }).filter(Boolean);
  const terminal = data.terminals.find(row => (row.terminalId || row.id) === terminalIds[0]);
  return terminal?.code || terminal?.name || "";
}
function flightInfoResourceDetails(operation, type) {
  if (!operation) return [];
  const items = [];
  const terminal = operationTerminalLabel(operation);
  const gate = resourceCode(operation.gateId, data.gates);
  if (terminal) items.push(["Terminal", terminal]);
  if (gate) items.push(["Gate", gate]);
  if (type === "departures") {
    const counters = (operation.counterIds || []).map(id => resourceCode(id, data.counters)).filter(Boolean);
    if (counters.length) items.push(["Check-in", counters.join(", ")]);
  } else {
    const belt = resourceCode(operation.beltId, data.baggageBelts);
    if (belt) items.push(["Baggage belt", belt]);
  }
  return items;
}
async function loadFlightInformation() {
  if (state.flightInfoLoading) return;
  const airportId = clean($("#flight-info-airport")?.value || "");
  if (!airportId) {
    $("#flight-info-list").innerHTML = emptyState("Choose an airport", "Select an active airport to view its departures and arrivals.");
    return;
  }
  state.flightInfoLoading = true;
  setBusy(true, "Updating flight information", "Retrieving the latest airport schedule.");
  try {
    const [departureSnapshot, arrivalSnapshot, operationSnapshot] = await Promise.all([
      getDocs(query(collection(db, "flights"), where("originAirportId", "==", airportId))),
      getDocs(query(collection(db, "flights"), where("destinationAirportId", "==", airportId))),
      getDocs(query(collection(db, "flightOperations"), where("airportId", "==", airportId)))
    ]);
    const byId = new Map();
    [...departureSnapshot.docs, ...arrivalSnapshot.docs].forEach(row => byId.set(row.id, {...row.data(), id:row.id}));
    state.flightInfo = {airportId, flights:[...byId.values()], operations:operationSnapshot.docs.map(row => ({...row.data(), id:row.id})), updatedAt:new Date()};
    renderFlightInformation();
  } catch (error) {
    $("#flight-info-list").innerHTML = emptyState("Flight information unavailable", errorText(error));
  } finally {
    state.flightInfoLoading = false;
    setBusy(false);
  }
}
function renderFlightInformation() {
  const info = state.flightInfo;
  if (!info) return;
  const type = state.flightInfoTab;
  const date = clean($("#flight-info-date")?.value || "");
  const search = clean($("#flight-info-search")?.value || "").toLowerCase();
  const isDeparture = type === "departures";
  const airport = data.airports.find(row => airportIdOf(row) === info.airportId);
  const dateField = isDeparture ? "scheduledDeparture" : "scheduledArrival";
  const operationType = isDeparture ? "departure" : "arrival";
  const rows = info.flights.filter(flight => {
    const airportMatch = isDeparture ? flight.originAirportId === info.airportId : flight.destinationAirportId === info.airportId;
    if (!airportMatch) return false;
    const scheduleDate = localDateKey(flight[dateField]);
    if (date && scheduleDate !== date) return false;
    const routeAirportId = isDeparture ? flight.destinationAirportId : flight.originAirportId;
    const text = [flight.flightNumber, flight.flightId, airportCode(routeAirportId), airportName(routeAirportId)].join(" ").toLowerCase();
    return !search || text.includes(search);
  }).sort((a,b) => toMillis(a[dateField]) - toMillis(b[dateField]));
  const allDepartures = info.flights.filter(flight => flight.originAirportId === info.airportId && (!date || localDateKey(flight.scheduledDeparture) === date)).length;
  const allArrivals = info.flights.filter(flight => flight.destinationAirportId === info.airportId && (!date || localDateKey(flight.scheduledArrival) === date)).length;
  $("#flight-info-departure-count").textContent = String(allDepartures);
  $("#flight-info-arrival-count").textContent = String(allArrivals);
  $("#flight-info-kicker").textContent = isDeparture ? "LEAVING THIS AIRPORT" : "ARRIVING AT THIS AIRPORT";
  $("#flight-info-heading").textContent = isDeparture ? "Departures" : "Arrivals";
  $("#flight-info-updated").textContent = `Updated ${new Intl.DateTimeFormat("en-MY", {hour:"2-digit",minute:"2-digit",hour12:false}).format(info.updatedAt)}`;
  if (!rows.length) {
    $("#flight-info-list").innerHTML = emptyState(isDeparture ? "No departures found" : "No arrivals found", `There are no matching ${type} for ${airport?.name || "this airport"}${date ? ` on ${formatDate(`${date}T12:00:00`)}` : ""}. Try another date or search term.`);
    return;
  }
  $("#flight-info-list").innerHTML = rows.map(flight => {
    const operation = operationForAirportFlight(flight, operationType, info.airportId, info.operations);
    const status = passengerFlightStatus(flight, operation);
    const scheduled = flight[dateField];
    const estimated = isDeparture ? operation?.estimatedDeparture : operation?.estimatedArrival;
    const time = estimated || scheduled;
    const destinationId = isDeparture ? flight.destinationAirportId : flight.originAirportId;
    const routeCode = airportCode(destinationId);
    const routeName = airportName(destinationId);
    const details = flightInfoResourceDetails(operation, type);
    return `<article class="passenger-flight-info-card fade-in">
      <div class="passenger-flight-info-time"><strong>${esc(formatTime(time))}</strong><small>${estimated && toMillis(estimated) !== toMillis(scheduled) ? `Estimated · ${esc(formatTime(scheduled))} scheduled` : "Local airport time"}</small></div>
      <div class="passenger-flight-info-route"><span class="passenger-flight-number">${esc(flight.flightNumber || flight.flightId || flight.id)}</span><strong>${esc(routeName)}</strong><small>${esc(routeCode)} · ${isDeparture ? "Destination" : "Origin"}</small></div>
      <div class="passenger-flight-info-status">${safeStatus(status)}<small>${esc(isDeparture ? "Departure" : "Arrival")} · ${esc(formatDate(scheduled))}</small></div>
      <div class="passenger-flight-info-details">${details.length ? details.map(([label,value]) => `<span><small>${esc(label)}</small><strong>${esc(value)}</strong></span>`).join("") : `<span><small>Airport details</small><strong>Not assigned yet</strong></span>`}</div>
    </article>`;
  }).join("");
}

function showView(view) {
  const ids = ["home","booking","manage","flight-info","confirmation"];
  ids.forEach(id => {
    const node = $(`#${id}-view`);
    node.hidden = id !== view;
    node.classList.toggle("active", id === view);
  });
  state.view = view;
  $$(".nav-link[data-view]").forEach(node => node.classList.toggle("active", node.dataset.view === view || (view === "booking" && node.dataset.view === "home")));
  $(".main-nav").classList.remove("open");
  $("#menu-toggle").setAttribute("aria-expanded","false");
  window.scrollTo({top:0,behavior:"smooth"});
  if (view === "flight-info") loadFlightInformation();
}
function aircraftForFlight(flight) {
  return data.aircraft.find(a => (a.aircraftId || a.id) === flight.aircraftId) || null;
}
function seatMapForAircraft(aircraft) {
  if (!aircraft?.seatMapId) return null;
  return data.seatMaps.find(s => (s.seatMapId || s.id) === aircraft.seatMapId || s.aircraftId === (aircraft.aircraftId || aircraft.id)) || null;
}
async function startBooking(flightId) {
  const flight = data.flights.find(f => (f.flightId || f.id) === flightId);
  if (!flight) throw new Error("This flight is no longer available.");
  const aircraft = aircraftForFlight(flight);
  const seatMap = seatMapForAircraft(aircraft);
  const packages = packagesForFlight(flight);
  if (!aircraft || !seatMap || !Array.isArray(seatMap.seatDefinitions) || !seatMap.seatDefinitions.length) {
    throw new Error("This flight does not have a complete aircraft seat map yet. Ask the Airline Admin to link a valid Seat Map.");
  }
  if (!packages.length) throw new Error("No fare package is connected to this flight yet.");
  const pax = state.search?.pax || 1;
  state.booking = {
    flight, aircraft, seatMap, packages, packageId:packages[0].packageId || packages[0].id,
    passengerCount:pax, sessionId:sessionStorage.getItem(SESSION_KEY) || randomId("SESSION"),
    step:0, seatMode:"auto", assignments:Array(pax).fill(null), activePassenger:0,
    meals:Array(pax).fill(""), passengers:[], contact:{}, holds:[], holdExpiresAt:0,
    payment:{}, createdAt:null
  };
  sessionStorage.setItem(SESSION_KEY, state.booking.sessionId);
  await refreshSeatOccupancy();
  const freeSeats = seatMap.seatDefinitions.filter(seat => !seatIsTaken(seat.seatCode));
  if (freeSeats.length < pax) {
    state.booking = null;
    throw new Error(`Only ${freeSeats.length} seat(s) remain available for this flight. Choose fewer passengers or another flight.`);
  }
  const complimentary = freeSeats.filter(seat => Number(seat.seatFee || 0) === 0);
  if (complimentary.length >= pax) {
    state.booking.assignments = complimentary.slice(0,pax).map(seat => ({seatCode:seat.seatCode}));
  } else {
    state.booking.seatMode = "self";
  }
  showView("booking");
  renderBookingStep();
  startHoldCountdown();
}
function selectedPackage() {
  return state.booking.packages.find(p => (p.packageId || p.id) === state.booking.packageId) || state.booking.packages[0];
}
function priceForAssignment(assignment) {
  const def = assignment ? state.booking.seatMap.seatDefinitions.find(s => s.seatCode === assignment.seatCode) : null;
  return Number(def?.seatFee || 0);
}
function currentTotal() {
  if (!state.booking) return 0;
  const pkg = selectedPackage();
  const fare = Number(pkg?.price || 0) * state.booking.passengerCount;
  const seats = state.booking.assignments.reduce((sum, item) => sum + priceForAssignment(item), 0);
  return {fare, seats, total:fare+seats};
}
async function refreshSeatOccupancy() {
  const flightId = state.booking.flight.flightId || state.booking.flight.id;
  const snapshot = await getDocs(query(collection(db,"seatHolds"),where("flightId","==",flightId)));
  state.booking.occupied = new Map(snapshot.docs.map(row => [row.id,{...row.data(),id:row.id}]));
}
function holdIdFor(flightId, seatCode) { return `${safeId(flightId)}__${safeId(seatCode)}`; }
function seatIsTaken(seatCode) {
  const flightId = state.booking.flight.flightId || state.booking.flight.id;
  const record = state.booking.occupied?.get(holdIdFor(flightId, seatCode));
  if (!record) return false;
  if (record.state === "booked") return true;
  if (record.state === "held" && toMillis(record.expiresAt) > Date.now() && record.sessionId !== state.booking.sessionId) return true;
  return false;
}
async function releaseOwnHolds(except = []) {
  const booking = state.booking;
  if (!booking) return;
  const keep = new Set(except);
  const records = [...(booking.occupied?.values() || [])].filter(row => row.sessionId === booking.sessionId && row.state === "held" && !keep.has(row.seatCode));
  if (!records.length) return;
  // Re-read current documents transactionally so an expired hold now owned by another session is never released accidentally.
  try {
    await runTransaction(db,async tx => {
      const refs = records.map(row => doc(db,"seatHolds",row.id));
      const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
      snapshots.forEach((snapshot,index) => {
        if (!snapshot.exists()) return;
        const current = snapshot.data();
        if (current.sessionId === booking.sessionId && current.state === "held") {
          tx.update(refs[index],{state:"released",releasedAt:serverTimestamp(),updatedAt:serverTimestamp()});
        }
      });
    });
  } catch(error) {
    console.warn("Seat hold release",error);
  }
}
async function reserveSelectedSeats() {
  const booking = state.booking;
  const assignments = booking.assignments;
  if (assignments.length !== booking.passengerCount || assignments.some(item => !item?.seatCode)) throw new Error("Assign one seat to every passenger before continuing.");
  const codes = assignments.map(a => a.seatCode);
  if (new Set(codes).size !== codes.length) throw new Error("Each passenger must have a different seat.");
  await refreshSeatOccupancy();
  const flightId = booking.flight.flightId || booking.flight.id;
  const newHoldIds = codes.map(code => holdIdFor(flightId,code));
  const holdRefs = newHoldIds.map(id => doc(db,"seatHolds",id));
  const expiresAtMs = Date.now() + 8*60*1000;
  await runTransaction(db,async tx => {
    const snapshots = await Promise.all(holdRefs.map(ref => tx.get(ref)));
    snapshots.forEach((snap,index) => {
      if (!snap.exists()) return;
      const old = snap.data();
      const expiry = toMillis(old.expiresAt);
      const stillHeld = old.state === "held" && expiry > Date.now() && old.sessionId !== booking.sessionId;
      if (old.state === "booked" || stillHeld) throw new Error(`Seat ${codes[index]} was just taken. Please select another seat.`);
    });
    holdRefs.forEach((ref,index) => {
      tx.set(ref,{
        holdId:newHoldIds[index], flightId, seatCode:codes[index], sessionId:booking.sessionId,
        state:"held", expiresAt:Timestamp.fromMillis(expiresAtMs),
        createdAt:serverTimestamp(), updatedAt:serverTimestamp()
      },{merge:true});
    });
  });
  await releaseOwnHolds(codes);
  booking.holds = codes;
  booking.holdExpiresAt = expiresAtMs;
  await refreshSeatOccupancy();
}
function renderBookingStep() {
  const b = state.booking;
  if (!b) return;
  const names = ["Choose your fare", "Find your seat", "A few extras", "Passenger details", "Review your journey", "Simulated payment"];
  const subtitles = ["Choose the package that feels right for this journey.","Choose complimentary automatic seating or select your own seats.","Review your included services and meal preferences.","Use fictional details only. No identity document is required.","Check the details before you complete your simulated booking.","No payment gateway or real card details are used."];
  $("#booking-title").textContent = b.step === 5 ? "Ready for take-off?" : names[b.step] + ".";
  $("#booking-subtitle").textContent = subtitles[b.step];
  $$("#booking-stepper li").forEach((li,index) => {
    li.classList.toggle("current",index===b.step);
    li.classList.toggle("done",index<b.step);
  });
  const content = $("#booking-step-content");
  content.innerHTML = renderStepContent(b);
  content.classList.remove("fade-in"); void content.offsetWidth; content.classList.add("fade-in");
  renderBookingSummary();
  if (b.step === 1) renderSeatAssignmentList();
}
function renderStepContent(b) {
  if (b.step === 0) return renderPackageStep(b);
  if (b.step === 1) return renderSeatStep(b);
  if (b.step === 2) return renderExtrasStep(b);
  if (b.step === 3) return renderPassengersStep(b);
  if (b.step === 4) return renderReviewStep(b);
  if (b.step === 5) return renderPaymentStep(b);
  return "";
}
function renderPackageStep(b) {
  return `<div class="step-heading"><div class="section-kicker">01 / FARE SELECTION</div><h2>Pick your travel experience</h2><p>Packages are configured by Blyns Airlines Admin for this flight.</p></div>
    <div class="package-grid">${b.packages.map(pkg => {
      const id = pkg.packageId || pkg.id;
      const selected = id === b.packageId;
      const baggage = pkg.baggageAllowance || {};
      const benefits = [`${Number(baggage.cabinKg||0)} kg cabin baggage`,`${Number(baggage.checkedKg||0)} kg checked baggage`,...(pkg.insurance?["Travel insurance included"]:[]),...(pkg.includedServices||[])];
      return `<article class="package-card ${selected?"selected":""}" data-package="${esc(id)}" tabindex="0" role="button" aria-pressed="${selected}"><div class="package-top"><span class="package-class">${esc(pkg.fareClass || "Fare")}</span><span class="package-choice">✓</span></div><div class="package-price">${money(pkg.price)} <small style="font:600 9px var(--font);color:#91a0b4">/ person</small></div><h3>${esc(pkg.name || "Flight package")}</h3><p>${esc((pkg.includedServices||[]).slice(0,2).join(" · ") || "A simple fare for your journey.")}</p><ul>${benefits.slice(0,5).map(item=>`<li>${esc(item)}</li>`).join("")}</ul></article>`;
    }).join("")}</div>
    <div class="step-actions"><button class="text-button" data-prev-step>Cancel booking</button><button class="btn btn-primary" data-next-step>Continue to seat <span>→</span></button></div>`;
}
function renderSeatStep(b) {
  const layout = b.seatMap.cabinLayout || {};
  const columns = Array.isArray(layout.columns) ? layout.columns : [...new Set(b.seatMap.seatDefinitions.map(s=>s.column))];
  const rows = [...new Set(b.seatMap.seatDefinitions.map(s=>Number(s.row)))].sort((a,b)=>a-b);
  const seats = b.seatMap.seatDefinitions;
  const mapRows = rows.map(row => {
    const items = columns.map((column,index) => {
      const seat = seats.find(s=>Number(s.row)===row && String(s.column)===String(column));
      if (!seat) return `<span class="seat-btn" style="visibility:hidden"></span>`;
      const taken = seatIsTaken(seat.seatCode);
      const assigned = b.assignments.some(a=>a?.seatCode===seat.seatCode);
      const premium = Number(seat.seatFee||0)>0 || seat.extraLegroom || seat.exitRow;
      const aisle = columns.length >= 4 && index === Math.floor(columns.length/2);
      const classes = [premium?"premium":"",assigned?"selected":"",taken?"occupied":"",aisle?"aisle-gap":""].filter(Boolean).join(" ");
      return `<button type="button" class="seat-btn ${classes}" data-seat="${esc(seat.seatCode)}" ${taken?"disabled":""} title="${esc(seat.seatCode)} · ${premium?money(seat.seatFee||0):"Complimentary"}">${esc(seat.seatCode)}</button>`;
    }).join("");
    return `<div class="seat-row"><span class="row-no">${row}</span>${items}</div>`;
  }).join("");
  return `<div class="step-heading"><div class="section-kicker">02 / SEAT SELECTION</div><h2>Make yourself comfortable</h2><p>${esc(b.aircraft.model || "Aircraft")} cabin · ${seats.length} configured seats · ${b.passengerCount} passenger(s)</p></div>
    <div class="seat-mode-row"><button class="choice-chip ${b.seatMode==="auto"?"active":""}" data-seat-mode="auto">✦ Automatic · Free</button><button class="choice-chip ${b.seatMode==="self"?"active":""}" data-seat-mode="self">Choose my seats</button></div>
    <div class="seat-legend"><span class="legend-item"><i class="legend-swatch"></i> Available</span><span class="legend-item"><i class="legend-swatch selected"></i> Selected</span><span class="legend-item"><i class="legend-swatch occupied"></i> Unavailable</span><span class="legend-item"><i class="legend-swatch premium"></i> Special seat / fee may apply</span></div>
    <div class="seat-workspace"><div class="seat-map-shell"><div class="seat-cockpit">FRONT OF AIRCRAFT</div><div class="seat-grid">${mapRows}</div></div><aside class="seat-side"><h3>Passenger seat assignment</h3><div class="seat-passenger-list">${b.assignments.map((a,index)=>`<button class="seat-passenger ${b.activePassenger===index?"active":""}" data-active-passenger="${index}"><strong>Passenger ${index+1}</strong>${a?`${esc(a.seatCode)} · ${money(priceForAssignment(a))}`:"Select a seat"}</button>`).join("")}</div><p class="seat-side-note">${b.seatMode==="auto"?"Automatic seating assigns the first available complimentary seat to each passenger.":"Choose a passenger, then select one available seat on the cabin map. Special seat fees are added to your total."}</p></aside></div>
    <div class="step-actions"><button class="text-button" data-prev-step>Back to packages</button><button class="btn btn-primary" data-next-step>Confirm seats <span>→</span></button></div>`;
}
function renderSeatAssignmentList() {
  // Kept as a separate hook so the seat grid can be refreshed without losing the rest of the checkout view.
}
function renderExtrasStep(b) {
  const pkg = selectedPackage();
  const meals = Array.isArray(pkg.meals) ? pkg.meals : [];
  const baggage = pkg.baggageAllowance || {};
  const allowance = baggage.model === "shared" ? `${Number(baggage.checkedKg||0)} kg checked baggage shared across this booking` : `${Number(baggage.checkedKg||0)} kg checked baggage per passenger`;
  return `<div class="step-heading"><div class="section-kicker">03 / INCLUDED SERVICES</div><h2>Make it your kind of trip</h2><p>Choose from the options configured in your selected fare package.</p></div>
    <div class="info-strip"><span>⌑</span><div><strong>${esc(pkg.name)}</strong><br>${esc(allowance)} · ${Number(baggage.cabinKg||0)} kg cabin baggage per passenger ${pkg.insurance?"· Insurance included":""}</div></div>
    ${meals.length ? `<div class="extras-grid">${b.meals.map((choice,index)=>`<div class="extra-row"><div><strong>Passenger ${index+1} meal</strong><small>Included package menu · no additional charge</small></div><select data-meal-index="${index}"><option value="">No meal selection</option>${meals.map(meal=>`<option value="${esc(meal)}" ${choice===meal?"selected":""}>${esc(meal)}</option>`).join("")}</select></div>`).join("")}</div>` : `<div class="empty-state"><div class="empty-icon">✦</div><strong>No meal selection is configured</strong><p>Your package benefits and baggage allowance are still included as displayed above.</p></div>`}
    <div class="step-actions"><button class="text-button" data-prev-step>Back to seats</button><button class="btn btn-primary" data-next-step>Continue to passengers <span>→</span></button></div>`;
}
function renderPassengersStep(b) {
  const passengerCards = Array.from({length:b.passengerCount},(_,index)=>{
    const passenger = b.passengers[index] || {};
    return `<section class="passenger-panel"><h3 class="panel-subtitle">Passenger ${index+1} ${index===0?"· Lead passenger":""}</h3><div class="form-grid"><div class="form-field"><label for="pax-${index}-name">FULL NAME</label><input id="pax-${index}-name" name="pax-${index}-name" value="${esc(passenger.fullName||"")}" placeholder="Fictional passenger name" required maxlength="80"></div><div class="form-field"><label for="pax-${index}-surname">SURNAME</label><input id="pax-${index}-surname" name="pax-${index}-surname" value="${esc(passenger.surname||"")}" placeholder="Family name" required maxlength="50"></div><div class="form-field"><label for="pax-${index}-type">PASSENGER TYPE</label><select id="pax-${index}-type" name="pax-${index}-type"><option value="adult" ${passenger.type!=="child"&&passenger.type!=="infant"?"selected":""}>Adult</option><option value="child" ${passenger.type==="child"?"selected":""}>Child</option><option value="infant" ${passenger.type==="infant"?"selected":""}>Infant</option></select></div><div class="form-field"><label>ASSIGNED SEAT</label><input value="${esc(b.assignments[index]?.seatCode||"—")}" readonly></div></div></section>`;
  }).join("");
  return `<div class="step-heading"><div class="section-kicker">04 / PASSENGER INFORMATION</div><h2>Who's travelling?</h2><p>Use fictional names and contact details only. Passport or identity numbers are not collected.</p></div>
    <form id="passenger-details-form" class="passenger-form" novalidate><section class="contact-panel"><h3 class="panel-subtitle">Booking contact</h3><div class="form-grid"><div class="form-field"><label for="contact-email">EMAIL (FICTIONAL)</label><input id="contact-email" name="contact-email" type="email" value="${esc(b.contact.email||"")}" placeholder="traveller@example.test" required maxlength="120"></div><div class="form-field"><label for="contact-phone">PHONE (FICTIONAL)</label><input id="contact-phone" name="contact-phone" type="tel" value="${esc(b.contact.phone||"")}" placeholder="+60 12 345 6789" required maxlength="30"></div></div></section>${passengerCards}<div class="step-actions"><button type="button" class="text-button" data-prev-step>Back to extras</button><button type="submit" class="btn btn-primary">Save passenger details <span>→</span></button></div></form>`;
}
function renderReviewStep(b) {
  const pkg=selectedPackage(), totals=currentTotal();
  const passengers=b.passengers.map((p,i)=>`<tr><td>${esc(p.fullName)} ${esc(p.surname)}<br><small>${esc(b.assignments[i]?.seatCode||"—")}</small></td><td>${esc(p.mealChoice||"No meal")}</td></tr>`).join("");
  return `<div class="step-heading"><div class="section-kicker">05 / BOOKING REVIEW</div><h2>Everything look right?</h2><p>Review your journey, passengers and total before simulated payment.</p></div>
    <div class="review-block"><table class="review-table"><tbody><tr><td>Flight</td><td>${esc(b.flight.flightNumber)} · ${esc(airportCode(b.flight.originAirportId))} → ${esc(airportCode(b.flight.destinationAirportId))}</td></tr><tr><td>Departure</td><td>${esc(formatDate(b.flight.scheduledDeparture))} · ${esc(formatTime(b.flight.scheduledDeparture))}</td></tr><tr><td>Arrival</td><td>${esc(formatDate(b.flight.scheduledArrival))} · ${esc(formatTime(b.flight.scheduledArrival))}</td></tr><tr><td>Package</td><td>${esc(pkg.name)} · ${esc(pkg.fareClass)}</td></tr><tr><td>Passengers</td><td>${b.passengerCount}</td></tr><tr><td>Fare (${b.passengerCount} × ${money(pkg.price)})</td><td>${money(totals.fare)}</td></tr><tr><td>Seat selection</td><td>${money(totals.seats)}</td></tr></tbody></table><div class="review-total"><span>SIMULATED TOTAL</span><strong>${money(totals.total)}</strong></div></div>
    <div class="step-heading" style="margin-top:23px;margin-bottom:10px"><h2 style="font-size:14px">Passenger list</h2></div><table class="review-table"><tbody>${passengers}</tbody></table>
    <div class="step-actions"><button class="text-button" data-prev-step>Back to passengers</button><button class="btn btn-primary" data-next-step>Continue to payment <span>→</span></button></div>`;
}
function renderPaymentStep(b) {
  const totals=currentTotal();
  return `<div class="step-heading"><div class="section-kicker">06 / SIMULATED PAYMENT</div><h2>Complete your booking.</h2><p>This is a virtual transaction for the Blyns Airlines simulation. No real payment is processed.</p></div>
    <div class="simulation-payment"><span class="payment-icon">▣</span><div><strong>Blyns Pay · Simulation</strong><small>Demo transaction · No card number, bank credentials or payment account required</small></div><span class="status-tag">Demo only</span></div>
    <table class="review-table"><tbody><tr><td>Booking total</td><td>${money(totals.total)}</td></tr><tr><td>Payment mode</td><td>Virtual payment simulation</td></tr><tr><td>Amount charged in real life</td><td>RM 0.00</td></tr></tbody></table>
    <div class="simulation-warning"><strong>Please remember:</strong> Blyns Airlines is a private simulation project. The payment action only marks this fictional booking as simulated-paid. Do not enter real financial or identity details.</div>
    <label class="agree-line"><input id="simulation-agree" type="checkbox"><span>I understand that this booking uses fictional data and the payment is simulated only.</span></label>
    <div class="step-actions"><button class="text-button" data-prev-step>Back to review</button><button class="btn btn-primary" id="complete-booking" ${b.busy?"disabled":""}>Complete simulated payment <span>→</span></button></div>`;
}
function renderBookingSummary() {
  const b=state.booking; if(!b) return;
  const pkg=selectedPackage(), totals=currentTotal();
  $("#booking-summary").innerHTML = `<div class="aside-kicker">YOUR JOURNEY SUMMARY</div><div class="aside-route"><div><strong>${esc(airportCode(b.flight.originAirportId))}</strong><small>${esc(airportName(b.flight.originAirportId))}</small></div><span class="route-line"></span><div style="text-align:right"><strong>${esc(airportCode(b.flight.destinationAirportId))}</strong><small>${esc(airportName(b.flight.destinationAirportId))}</small></div></div><div class="aside-divider"></div><div class="aside-row"><span>Flight</span><strong>${esc(b.flight.flightNumber)}</strong></div><div class="aside-row"><span>Departure</span><strong>${esc(formatDate(b.flight.scheduledDeparture))}<br>${esc(formatTime(b.flight.scheduledDeparture))}</strong></div><div class="aside-row"><span>Passengers</span><strong>${b.passengerCount}</strong></div><div class="aside-row"><span>Package</span><strong>${esc(pkg.name||"—")}</strong></div><div class="aside-row"><span>Seats</span><strong>${b.assignments.filter(Boolean).map(x=>esc(x.seatCode)).join(", ")||"Not selected"}</strong></div><div class="aside-divider"></div><div class="aside-row"><span>Fare</span><strong>${money(totals.fare)}</strong></div><div class="aside-row"><span>Seat fees</span><strong>${money(totals.seats)}</strong></div><div class="aside-total"><span>SIMULATION TOTAL</span><strong>${money(totals.total)}</strong></div><p class="aside-note">All amounts are fictional MYR values for the simulation. No real payment will be collected.</p>`;
}
function startHoldCountdown() {
  clearInterval(state.holdTimer);
  state.holdTimer = setInterval(() => {
    const b=state.booking;
    if(!b || !b.holdExpiresAt) { $("#hold-countdown").textContent="No seat held"; return; }
    const remaining=Math.max(0,b.holdExpiresAt-Date.now());
    const minutes=String(Math.floor(remaining/60000)).padStart(2,"0");
    const seconds=String(Math.floor((remaining%60000)/1000)).padStart(2,"0");
    $("#hold-countdown").textContent=remaining?`Seat held · ${minutes}:${seconds}`:"Seat hold expired";
    if(!remaining && b.step>=2) $("#hold-countdown").style.color="#c45b67";
  },1000);
}
async function handleNextStep() {
  const b=state.booking; if(!b) return;
  try {
    if(b.step===0) {
      const pkg=selectedPackage();
      if(!pkg) throw new Error("Choose a fare package first.");
      if(!b.seatMap.seatDefinitions || !b.seatMap.seatDefinitions.length) throw new Error("Seat map is empty.");
    }
    if(b.step===1) {
      if(b.assignments.some(a=>!a)) throw new Error("Please assign a seat to every passenger.");
      setBusy(true,"Securing your seats","Checking availability and holding the selected seats for eight minutes.");
      await reserveSelectedSeats();
      setBusy(false);
    }
    if(b.step===2) {
      // Meal choices are kept as package selections and stored with the passenger record.
    }
    if(b.step===3) return;
    if(b.step===4 && b.holdExpiresAt && b.holdExpiresAt<Date.now()) throw new Error("Your seat hold has expired. Go back to seat selection and reserve again.");
    b.step=Math.min(5,b.step+1);
    renderBookingStep();
  } catch(error) {
    setBusy(false);
    if(error.message?.includes("just taken")) {
      await refreshSeatOccupancy();
      renderBookingStep();
    }
    toast(errorText(error),"error");
  }
}
function setSeatMode(mode) {
  const b=state.booking; if(!b) return;
  b.seatMode=mode;
  b.assignments=Array(b.passengerCount).fill(null);
  if(mode==="auto") {
    const free=b.seatMap.seatDefinitions.filter(seat=>!seatIsTaken(seat.seatCode)&&Number(seat.seatFee||0)===0);
    if(free.length<b.passengerCount) {
      toast("There are not enough free seats for automatic seating. Choose your own seats instead.","error");
      b.seatMode="self";
    } else b.assignments=free.slice(0,b.passengerCount).map(seat=>({seatCode:seat.seatCode}));
  }
  renderBookingStep();
}
function selectSeat(seatCode) {
  const b=state.booking; if(!b || b.seatMode!=="self") return;
  const seat=b.seatMap.seatDefinitions.find(item=>item.seatCode===seatCode);
  if(!seat || seatIsTaken(seatCode)) return;
  const already=b.assignments.findIndex(item=>item?.seatCode===seatCode);
  if(already>=0) b.assignments[already]=null;
  else b.assignments[b.activePassenger]={seatCode};
  const next=b.assignments.findIndex(item=>!item);
  if(next>=0) b.activePassenger=next;
  renderBookingStep();
}
function submitPassengerDetails(form) {
  const b=state.booking;
  if(!form.reportValidity()) return;
  const formData=new FormData(form);
  const email=clean(formData.get("contact-email"));
  const phone=clean(formData.get("contact-phone"));
  if(!email.endsWith(".test") && !email.includes("example")) {
    // Fictional addresses are encouraged; this warning does not require a particular mailbox domain.
  }
  const passengers=[];
  for(let i=0;i<b.passengerCount;i++) {
    const fullName=clean(formData.get(`pax-${i}-name`));
    const surname=clean(formData.get(`pax-${i}-surname`));
    if(!fullName || !surname) { toast(`Enter a name and surname for passenger ${i+1}.`,"error"); return; }
    passengers.push({fullName,surname,type:clean(formData.get(`pax-${i}-type`))||"adult",mealChoice:b.meals[i]||""});
  }
  b.contact={email,phone};
  b.passengers=passengers;
  b.step=4;
  renderBookingStep();
}

async function generateUniquePnr() {
  for(let attempt=0;attempt<12;attempt++) {
    const pnr=`BL${randomPart(6)}`;
    const existing=await getDoc(doc(db,"bookings",pnr));
    if(!existing.exists()) return pnr;
  }
  throw new Error("Could not allocate a booking reference. Please retry.");
}
async function completeBooking() {
  const b=state.booking;
  if(!b || !$("#simulation-agree")?.checked) { toast("Please confirm the simulation notice before continuing.","error"); return; }
  if(!b.holdExpiresAt || b.holdExpiresAt<Date.now()) { toast("Seat hold expired. Please reserve your seats again.","error"); b.step=1; await refreshSeatOccupancy(); renderBookingStep(); return; }
  if(b.passengers.length!==b.passengerCount) { toast("Passenger details are incomplete.","error"); b.step=3; renderBookingStep(); return; }
  setBusy(true,"Completing your simulated booking","Writing the paid booking and passenger records to Firestore.");
  try {
    const pnr=await generateUniquePnr();
    // PNR uniqueness gives every related identifier a deterministic unique namespace.
    const bookingId=`BK${pnr}`;
    const flightId=b.flight.flightId || b.flight.id;
    const pkg=selectedPackage();
    const totals=currentTotal();
    const paymentReference=`SIM-${randomPart(8)}`;
    // PNR is also the booking document ID, providing a collision-safe unique reference.
    const bookingRef=doc(db,"bookings",pnr);
    const passengerRows=b.passengers.map((passenger,index)=>{
      const sequence=String(index+1).padStart(2,"0");
      const passengerId=`PAX_${pnr}_${sequence}`;
      const ticketNumber=`BY${pnr}${sequence}`;
      return {
        passengerId, bookingId, PNR:pnr, flightId, ticketNumber,
        fullName:passenger.fullName, surname:passenger.surname, passengerType:passenger.type,
        seat:b.assignments[index].seatCode, farePackageId:pkg.packageId || pkg.id,
        fareClass:pkg.fareClass || "Economy", mealChoice:passenger.mealChoice || "",
        baggageAllowance:pkg.baggageAllowance || {model:"individual",checkedKg:0,cabinKg:0},
        originAirportId:b.flight.originAirportId, destinationAirportId:b.flight.destinationAirportId,
        flightNumber:b.flight.flightNumber || "", scheduledDeparture:b.flight.scheduledDeparture || null,
        checkInStatus:"not-checked-in", journeyStatus:"booked",
        airlineProcessingStatus:"pending", airportHandoffStatus:"awaiting-airline",
        airportSentAt:null, createdAt:serverTimestamp()
      };
    });
    const payment = {simulated:true,status:"paid",method:"virtual-simulation",reference:paymentReference,amount:totals.total,currency:"MYR",paidAt:serverTimestamp()};
    const lead = b.passengers[0];
    const bookingDoc = {
      bookingId, PNR:pnr, flightId, bookingStatus:"confirmed",
      contactName:`${lead.fullName} ${lead.surname}`, contactSurname:lead.surname,
      contactEmail:b.contact.email, contactPhone:b.contact.phone,
      passengerCount:b.passengerCount, farePackageId:pkg.packageId || pkg.id,
      totals:{currency:"MYR",fareSubtotal:totals.fare,seatFees:totals.seats,total:totals.total},
      paymentSimulation:payment, paymentStatus:"simulated-paid",
      airlineProcessingStatus:"pending", airportHandoffStatus:"awaiting-airline",
      checkInStatus:"not-checked-in", createdAt:serverTimestamp()
    };
    const passengerRefs=passengerRows.map(row=>doc(db,"passengers",row.passengerId));
    // Payment confirms the booking only. Airline processing and Airport handoff happen later.
    // No boarding-pass QR or ticket document is issued before counter/kiosk check-in.
    const holdRefs=b.assignments.map(item=>doc(db,"seatHolds",holdIdFor(flightId,item.seatCode)));
    await runTransaction(db,async tx=>{
      const holdSnapshots=await Promise.all(holdRefs.map(ref=>tx.get(ref)));
      holdSnapshots.forEach((snap,index)=>{
        if(!snap.exists()) throw new Error(`Seat ${b.assignments[index].seatCode} is no longer held. Please try again.`);
        const hold=snap.data();
        const expiry=toMillis(hold.expiresAt);
        if(hold.sessionId!==b.sessionId || hold.state!=="held" || expiry<=Date.now()) throw new Error(`Seat ${b.assignments[index].seatCode} reservation has expired or changed.`);
      });
      const bookingExisting=await tx.get(bookingRef);
      if(bookingExisting.exists()) throw new Error("Booking identifier collision. Please try again.");
      tx.set(bookingRef,bookingDoc);
      passengerRefs.forEach((ref,index)=>tx.set(ref,passengerRows[index]));
      holdRefs.forEach((ref,index)=>tx.update(ref,{state:"booked",bookingId,PNR:pnr,passengerId:passengerRows[index].passengerId,expiresAt:null,updatedAt:serverTimestamp()}));
    });
    const created={booking:bookingDoc,passengers:passengerRows,flight:b.flight,airports:data.airports,package:pkg};
    state.manage=created;
    sessionStorage.removeItem(SESSION_KEY);
    clearInterval(state.holdTimer);
    state.booking=null;
    setBusy(false);
    renderConfirmation(created);
    showView("confirmation");
    toast(`Booking confirmed · ${pnr}`,"success");
  } catch(error) {
    try {
      await releaseOwnHolds([]);
      b.holds=[];
      b.holdExpiresAt=0;
      await refreshSeatOccupancy();
      b.step=1;
      renderBookingStep();
    } catch(releaseError) {
      console.warn("Could not release seat holds after checkout failure",releaseError);
    }
    setBusy(false);
    toast(`${errorText(error)} Your seat reservation has been released where possible; please confirm seats again before retrying.`,"error");
  }
}

function isPassengerCheckedIn(passenger) {
  return ["checked-in","checkedin","checked"].includes(normal(passenger?.checkInStatus));
}
function boardingQrPayload(passenger) {
  if(!isPassengerCheckedIn(passenger)) return "";
  return clean(passenger?.boardingPassQrPayload || passenger?.qrPayload || "");
}
function renderQr(node, booking, passenger, size=120) {
  if(!node) return;
  node.innerHTML="";
  const payload=boardingQrPayload(passenger);
  if(!payload) {
    node.textContent=isPassengerCheckedIn(passenger) ? "Boarding QR pending" : "Issued after counter / kiosk check-in";
    node.classList.add("qr-pending");
    return;
  }
  if(typeof window.QRCode!=="function") { node.textContent="QR unavailable"; return; }
  new window.QRCode(node,{text:payload,width:size,height:size,colorDark:"#1d3150",colorLight:"#ffffff",correctLevel:window.QRCode.CorrectLevel?.M || 0});
}
function renderConfirmation(result) {
  const {booking,passengers,flight}=result;
  const total=booking.totals?.total ?? 0;
  $("#confirmation-content").innerHTML = `<div class="success-emblem">✓</div><div class="section-kicker">BOOKING CONFIRMED</div><h1>Your journey is on the books.</h1><p>Your simulated payment is complete. Your passenger details are now in the Airline processing queue.</p>
    <div class="confirmation-pnr"><div><small>YOUR BOOKING REFERENCE (PNR)</small><strong id="confirmation-pnr">${esc(booking.PNR)}</strong></div><button data-copy-pnr="${esc(booking.PNR)}">Copy reference</button></div>
    <div class="confirmation-meta"><div class="meta-card"><small>FLIGHT</small><strong>${esc(flight.flightNumber)}</strong></div><div class="meta-card"><small>JOURNEY</small><strong>${esc(airportCode(flight.originAirportId))} → ${esc(airportCode(flight.destinationAirportId))}</strong></div><div class="meta-card"><small>SIMULATED TOTAL</small><strong>${money(total)}</strong></div></div>
    <div class="confirmation-actions"><button class="btn btn-primary" id="download-documents">Download booking itinerary <span>↓</span></button><button class="btn btn-outline" id="manage-current-booking">Manage this booking</button></div>
    <div class="cancel-panel" style="margin-top:18px"><h3>Check-in is not available yet</h3><p>Your booking is confirmed, but you are not checked in. Boarding pass and QR will only be issued after check-in at the airport counter or self-service kiosk. Keep your PNR for that process.</p></div>
    <div class="section-kicker">PASSENGER ITINERARY</div><h2 style="font:800 20px var(--display);margin:6px 0 14px">Passenger details</h2>
    <div class="confirmation-ticket-list">${passengers.map((p,index)=>`<article class="confirmation-ticket"><div class="confirmation-ticket-head"><div><h3>${esc(p.fullName)} ${esc(p.surname)}</h3><small>Passenger ID · ${esc(p.passengerId)} · Ticket number · ${esc(p.ticketNumber)}</small></div><span class="status-tag">Check-in pending</span></div><div class="ticket-layout"><div class="ticket-data"><div><small>FLIGHT</small><strong>${esc(flight.flightNumber)}</strong></div><div><small>SEAT</small><strong>${esc(p.seat||"—")}</strong></div><div><small>DEPARTURE</small><strong>${esc(formatTime(flight.scheduledDeparture))}</strong></div><div><small>FROM</small><strong>${esc(airportCode(flight.originAirportId))}</strong></div><div><small>TO</small><strong>${esc(airportCode(flight.destinationAirportId))}</strong></div><div><small>FARE</small><strong>${esc(p.fareClass||"—")}</strong></div></div><div class="qr-large qr-pending">Boarding pass QR will be issued after check-in.</div></div></article>`).join("")}</div>
    <div class="confirmation-note">Booking receipt and itinerary only. This document is not a boarding pass and does not provide airport access. Payment is simulated only.</div>`;
  $("#download-documents").onclick=()=>downloadDocuments(result);
  $("#manage-current-booking").onclick=async()=>{
    $("#lookup-pnr").value=booking.PNR;
    $("#lookup-surname").value=passengers[0]?.surname || "";
    showView("manage");
    setBusy(true,"Opening your booking","Retrieving the saved passenger and ticket details.");
    try { const found=await lookupBooking(booking.PNR,passengers[0]?.surname||""); renderManageResult(found); }
    catch(error) { $("#manage-result").innerHTML=emptyState("We couldn't retrieve this booking",errorText(error)); }
    finally { setBusy(false); }
  };
}

async function refreshTicketDocumentVersions(booking,passengers,flight,tickets) {
  if (!flight || !passengers.length || !tickets.length) return tickets;
  const snapshot = passengerFlightSnapshot(flight);
  const updates = [];
  const batch = writeBatch(db);
  passengers.forEach(passenger => {
    if(!isPassengerCheckedIn(passenger)) return;
    const docs = tickets.filter(item => item.passengerId === passenger.passengerId)
      .sort((a,b) => Number(b.version || 0) - Number(a.version || 0));
    if(!docs.length) return;
    const activeDocs = docs.filter(item => item.status === "active");
    const latestActive = activeDocs[0] || null;
    if (latestActive && sameFlightSnapshot(latestActive.referenceMetadata?.flightSnapshot,snapshot)) return;
    const nextVersion = Math.max(0,...docs.map(item=>Number(item.version || 0))) + 1;
    activeDocs.forEach(item => batch.update(doc(db,"ticketsDocuments",item.documentId || item.id),{status:"superseded",supersededAt:serverTimestamp()}));
    const documentId = nextVersion === 1 ? `DOC_${passenger.ticketNumber}` : `DOC_${passenger.ticketNumber}_V${nextVersion}`;
    const next = {
      documentId, bookingId:booking.bookingId, passengerId:passenger.passengerId,
      type:"e-ticket-itinerary", version:nextVersion, status:"active", generatedAt:serverTimestamp(),
      ticketNumber:passenger.ticketNumber, referenceMetadata:{flightSnapshot:snapshot}
    };
    batch.set(doc(db,"ticketsDocuments",documentId),next);
    updates.push({...next,generatedAt:new Date(),id:documentId});
  });
  if (updates.length) {
    await batch.commit();
    const updatedPassengers = new Set(updates.map(item=>item.passengerId));
    tickets = tickets.map(item => updatedPassengers.has(item.passengerId) && item.status === "active" ? {...item,status:"superseded"} : item);
    tickets.push(...updates);
  }
  return tickets;
}

async function lookupBooking(pnr,surname) {
  const ref=await getDoc(doc(db,"bookings",pnr));
  if(!ref.exists()) throw new Error("No booking was found for that reference.");
  const booking={...ref.data(),id:ref.id};
  const passengersSnapshot=await getDocs(query(collection(db,"passengers"),where("bookingId","==",booking.bookingId)));
  const passengers=passengersSnapshot.docs.map(row=>({...row.data(),id:row.id}));
  const expected=clean(booking.contactSurname || passengers[0]?.surname).toLowerCase();
  if(!expected || expected!==surname.toLowerCase()) throw new Error("The passenger surname does not match this booking.");
  const [flightDoc,ticketSnapshot,caseSnapshot]=await Promise.all([
    getDoc(doc(db,"flights",booking.flightId)),
    getDocs(query(collection(db,"ticketsDocuments"),where("bookingId","==",booking.bookingId))),
    getDocs(query(collection(db,"cancellationsRefunds"),where("bookingId","==",booking.bookingId)))
  ]);
  const flight=flightDoc.exists()?{...flightDoc.data(),id:flightDoc.id}:null;
  let tickets=ticketSnapshot.docs.map(row=>({...row.data(),id:row.id}));
  const cases=caseSnapshot.docs.map(row=>({...row.data(),id:row.id}));
  passengers.forEach(passenger=>{
    const activeDocument=tickets.find(item=>item.passengerId===passenger.passengerId && item.status==="active");
    if(!passenger.boardingPassQrPayload && activeDocument?.boardingPassQrPayload) passenger.boardingPassQrPayload=activeDocument.boardingPassQrPayload;
    if(!passenger.boardingPassQrPayload && activeDocument?.qrPayload) passenger.boardingPassQrPayload=activeDocument.qrPayload;
  });
  if (flight) tickets=await refreshTicketDocumentVersions(booking,passengers,flight,tickets);
  const operations=flight?await getDocs(query(collection(db,"flightOperations"),where("flightId","==",booking.flightId))):null;
  return {booking,passengers,flight,tickets,cases,operations:operations?.docs.map(row=>({...row.data(),id:row.id}))||[]};
}
function renderManageResult(result) {
  state.manage=result;
  const {booking,passengers,flight,cases,operations}=result;
  const origin=flight?airportCode(flight.originAirportId):"—",dest=flight?airportCode(flight.destinationAirportId):"—";
  const departureOp=operations.find(o=>o.operationType==="departure");
  const flightStatus=passengerFlightStatus(flight,departureOp);
  const latestCase=cases.sort((a,b)=>toMillis(b.createdAt)-toMillis(a.createdAt))[0];
  const openCase=latestCase && ["requested","pending","under-review","in-review","approved"].includes(normal(latestCase.status));
  $("#manage-result").innerHTML = `<article class="booking-result-card fade-in"><div class="booking-result-head"><div><div class="section-kicker">BOOKING DETAILS</div><h2>${esc(flight?.flightNumber||booking.flightId||"Flight")}</h2><p>${esc(formatDate(flight?.scheduledDeparture))} · ${esc(booking.passengerCount)} passenger(s) · ${esc(booking.bookingStatus||"confirmed")} · Check-in pending</p><div style="margin-top:8px">${safeStatus(booking.bookingStatus||"confirmed")}</div></div><div class="pnr-box"><small>BOOKING REFERENCE</small><strong>${esc(booking.PNR)}</strong></div></div>
      <div class="manage-flight-status"><span>FLIGHT STATUS</span>${safeStatus(flightStatus)}${departureOp?.estimatedDeparture && toMillis(departureOp.estimatedDeparture)!==toMillis(flight?.scheduledDeparture)?`<small>Estimated departure ${esc(formatTime(departureOp.estimatedDeparture))}</small>`:""}${departureOp?.gateId?`<small>Gate ${esc(resourceCode(departureOp.gateId,data.gates))}</small>`:""}${departureOp?.counterIds?.length?`<small>Check-in ${esc(departureOp.counterIds.map(id=>resourceCode(id,data.counters)).join(", "))}</small>`:""}</div><div class="result-flight-strip"><div class="result-flight-point"><strong>${esc(origin)}</strong><small>${esc(airportName(flight?.originAirportId))}</small><small>${esc(formatTime(flight?.scheduledDeparture))}</small></div><div class="result-flight-mid"><b>✈</b>${esc(durationLabel(flight?.scheduledDeparture,flight?.scheduledArrival))}<br>Direct</div><div class="result-flight-point" style="text-align:right"><strong>${esc(dest)}</strong><small>${esc(airportName(flight?.destinationAirportId))}</small><small>${esc(formatTime(flight?.scheduledArrival))}</small></div></div>
      <div class="section-kicker">PASSENGER ITINERARY</div><div class="passenger-ticket-list">${passengers.map((p,index)=>`<div class="ticket-mini"><div><strong>${esc(p.fullName)} ${esc(p.surname)}</strong><small>${esc(p.ticketNumber)} · Seat ${esc(p.seat||"—")}</small><small>${esc(p.fareClass||"—")} · ${esc(p.checkInStatus||"not checked in")}</small></div><div class="ticket-qr ${boardingQrPayload(p)?"":"qr-pending"}" id="manage-qr-${index}">${boardingQrPayload(p)?"":"QR after check-in"}</div></div>`).join("")}</div>
      <div class="aside-note">Boarding pass QR is issued only after check-in at the airport counter or self-service kiosk. This booking is not a boarding pass.</div>
      <div class="result-actions"><button class="btn btn-primary" id="manage-download">Download booking itinerary</button><button class="btn btn-outline" data-copy-pnr="${esc(booking.PNR)}">Copy PNR</button><button class="btn btn-outline" id="manage-print">Print / save PDF</button></div>
      ${openCase?`<div class="cancel-panel"><h3>Cancellation / refund request</h3><p>Your cancellation/refund request is with Blyns Airlines. Current status: <strong>${esc(latestCase.status||"requested")}</strong>. The Airline Admin will review it; no real refund is involved.</p></div>`:booking.bookingStatus==="confirmed"?`<div class="cancel-panel"><h3>Need to cancel this booking?</h3><p>${latestCase?.status==="rejected"?"Your previous request was rejected. You may submit a new request if needed. ":""}Send a cancellation/refund request to Blyns Airlines. The Airline Admin will review the request. No real refund or payment reversal will occur.</p><form id="cancel-request-form" class="cancel-form"><div class="form-field"><label for="cancel-reason">REASON</label><select id="cancel-reason" required><option value="change-of-plans">Change of plans</option><option value="duplicate-booking">Duplicate booking</option><option value="flight-disruption">Flight disruption</option><option value="other">Other</option></select></div><button class="btn btn-warning" type="submit">Request cancellation</button></form></div>`:`<div class="cancel-panel"><h3>Booking status: ${esc(booking.bookingStatus)}</h3><p>This booking is not currently available for a new cancellation request.</p></div>`}
      <div class="aside-note">${departureOp?.gateId?`Departure gate assignment: ${esc(departureOp.gateId)} · `:""}Flight and local airport details may change. Check the passenger Flight Information page for the latest simulated airport updates.</div>
    </article>`;
  passengers.forEach((p,index)=>renderQr($(`#manage-qr-${index}`),booking,p,100));
  $("#manage-download").onclick=()=>downloadDocuments({booking,passengers,flight,airports:data.airports,package:data.packages.find(p=>(p.packageId||p.id)===booking.farePackageId)});
  $("#manage-print").onclick=()=>window.print();
  $("#cancel-request-form")?.addEventListener("submit",event=>{event.preventDefault();submitCancellationRequest(result,$("#cancel-reason").value);});
}
async function submitCancellationRequest(result,reason) {
  const {booking,cases}=result;
  if(cases.some(item=>["requested","pending","under-review","in-review","approved"].includes(normal(item.status)))) {
    toast("A cancellation/refund request is already open for this booking.","error"); return;
  }
  if(!["confirmed","paid","simulated-paid"].map(normal).includes(normal(booking.bookingStatus)) && booking.bookingStatus!=="confirmed") {
    toast("This booking is not eligible for a new request.","error"); return;
  }
  setBusy(true,"Submitting your request","Saving a simulated cancellation case.");
  try {
    const caseId=randomId("CASE");
    const amount=Number(booking.totals?.total ?? booking.totalAmount ?? 0);
    const caseDoc={caseId,bookingId:booking.bookingId,PNR:booking.PNR,flightId:booking.flightId,requestedBy:"passenger",requestType:"cancellation-refund",reason,status:"requested",simulatedRefundAmount:amount,currency:"MYR",bookingStatusBeforeRequest:booking.bookingStatus,createdAt:serverTimestamp(),processedAt:null};
    const batch=writeBatch(db);
    batch.set(doc(db,"cancellationsRefunds",caseId),caseDoc);
    batch.update(doc(db,"bookings",booking.id || booking.PNR),{bookingStatus:"cancellation-requested",refundRequestStatus:"requested",refundRequestId:caseId});
    await batch.commit();
    booking.bookingStatus="cancellation-requested";
    result.cases.push({...caseDoc,createdAt:new Date()});
    setBusy(false);
    renderManageResult(result);
    toast("Refund/cancellation request sent to Blyns Airlines for review.","success");
  } catch(error) { setBusy(false); toast(errorText(error),"error"); }
}

function qrDataUrl(booking,passenger) {
  return new Promise(resolve=>{
    const payload=boardingQrPayload(passenger);
    if(!payload || typeof window.QRCode!=="function") return resolve(null);
    const holder=document.createElement("div");
    holder.style.position="fixed";holder.style.left="-9999px";holder.style.top="-9999px";
    document.body.append(holder);
    try {
      new window.QRCode(holder,{text:payload,width:240,height:240,colorDark:"#1d3150",colorLight:"#ffffff",correctLevel:window.QRCode.CorrectLevel?.M||0});
      setTimeout(()=>{
        const canvas=holder.querySelector("canvas");
        const img=holder.querySelector("img");
        const value=canvas?.toDataURL("image/png") || (img?.src?.startsWith("data:")?img.src:null);
        holder.remove();resolve(value);
      },30);
    } catch { holder.remove(); resolve(null); }
  });
}
async function downloadDocuments(result) {
  const {booking,passengers,flight}=result;
  if(!booking || !passengers?.length) { toast("No ticket details are available.","error"); return; }
  if(!window.jspdf?.jsPDF) {
    toast("PDF library is unavailable. Use Print / Save as PDF instead.","error");
    window.print(); return;
  }
  setBusy(true,"Preparing your booking itinerary","Creating the receipt and passenger itinerary without an unissued boarding-pass QR.");
  try {
    const JsPDF=window.jspdf.jsPDF;
    const pdf=new JsPDF({orientation:"portrait",unit:"mm",format:"a4"});
    const pageW=210, margin=18;
    const pkg=result.package || data.packages.find(p=>(p.packageId||p.id)===booking.farePackageId);
    const total=Number(booking.totals?.total ?? booking.totalAmount ?? 0);
    pdf.setFillColor(237,244,255);pdf.rect(0,0,pageW,47,"F");
    pdf.setTextColor(35,58,89);pdf.setFont("helvetica","bold");pdf.setFontSize(18);pdf.text("BLYNS AIRLINES",margin,20);
    pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(105,128,158);pdf.text("PRIVATE FLIGHT SIMULATION  /  BOOKING RECEIPT",margin,28);
    pdf.setTextColor(50,94,151);pdf.setFont("helvetica","bold");pdf.setFontSize(11);pdf.text(`PNR  ${booking.PNR}`,margin,39);
    pdf.setTextColor(35,58,89);pdf.setFontSize(15);pdf.text("Booking receipt & itinerary",margin,62);
    pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(104,120,141);
    pdf.text(`Booking ID: ${booking.bookingId}`,margin,72);
    const createdLabel = formatDate(booking.createdAt);
    pdf.text(`Created: ${createdLabel === "—" ? formatDate(new Date()) : createdLabel}`,margin,78);
    pdf.text(`Booking status: ${booking.bookingStatus}`,margin,84);
    pdf.setDrawColor(222,231,243);pdf.line(margin,91,pageW-margin,91);
    pdf.setFont("helvetica","bold");pdf.setTextColor(43,65,93);pdf.setFontSize(10);pdf.text("JOURNEY DETAILS",margin,102);
    pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(92,111,137);
    pdf.text(`Flight: ${flight?.flightNumber || booking.flightId || "—"}`,margin,112);
    pdf.text(`From: ${airportCode(flight?.originAirportId)} - ${airportName(flight?.originAirportId)}`,margin,120);
    pdf.text(`To: ${airportCode(flight?.destinationAirportId)} - ${airportName(flight?.destinationAirportId)}`,margin,128);
    pdf.text(`Departure: ${formatDate(flight?.scheduledDeparture)}  ${formatTime(flight?.scheduledDeparture)}`,margin,136);
    pdf.text(`Arrival: ${formatDate(flight?.scheduledArrival)}  ${formatTime(flight?.scheduledArrival)}`,margin,144);
    pdf.text(`Fare package: ${pkg?.name || booking.farePackageId || "—"}`,margin,152);
    pdf.setDrawColor(222,231,243);pdf.line(margin,160,pageW-margin,160);
    pdf.setFont("helvetica","bold");pdf.setTextColor(43,65,93);pdf.text("PASSENGER BREAKDOWN",margin,171);
    let y=181;
    passengers.forEach((p,index)=>{
      pdf.setFont("helvetica","bold");pdf.setTextColor(57,80,110);pdf.text(`${index+1}. ${p.fullName} ${p.surname}`,margin,y);
      pdf.setFont("helvetica","normal");pdf.setTextColor(105,122,145);pdf.text(`Ticket: ${p.ticketNumber}   Seat: ${p.seat || "—"}   Fare: ${p.fareClass || "—"}`,margin,y+6);
      y+=15;
      if(y>218 && index<passengers.length-1){pdf.addPage();y=25;}
    });
    if(y>238){pdf.addPage();y=28;} else y+=4;
    pdf.setDrawColor(222,231,243);pdf.line(margin,y,pageW-margin,y);y+=12;
    pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(105,122,145);pdf.text("Fare subtotal",margin,y);pdf.text(money(booking.totals?.fareSubtotal||0),pageW-margin,y,{align:"right"});y+=7;
    pdf.text("Seat fees",margin,y);pdf.text(money(booking.totals?.seatFees||0),pageW-margin,y,{align:"right"});y+=9;
    pdf.setFont("helvetica","bold");pdf.setFontSize(12);pdf.setTextColor(47,93,151);pdf.text("SIMULATED TOTAL",margin,y);pdf.text(money(total),pageW-margin,y,{align:"right"});y+=14;
    pdf.setFillColor(255,247,232);pdf.roundedRect(margin,y,pageW-margin*2,19,3,3,"F");
    pdf.setFont("helvetica","bold");pdf.setFontSize(8);pdf.setTextColor(150,116,59);pdf.text("SIMULATION ONLY — NO REAL PAYMENT WAS PROCESSED.",margin+5,y+8);
    pdf.setFont("helvetica","normal");pdf.text("This document is not valid for actual travel or airport entry.",margin+5,y+14);
    for (const [index,p] of passengers.entries()) {
      pdf.addPage();
      pdf.setFillColor(237,244,255);pdf.rect(0,0,pageW,37,"F");
      pdf.setFont("helvetica","bold");pdf.setFontSize(16);pdf.setTextColor(35,58,89);pdf.text("BLYNS AIRLINES",margin,18);
      pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(105,128,158);pdf.text("PASSENGER ITINERARY  ·  SIMULATION DOCUMENT",margin,26);
      pdf.setFont("helvetica","bold");pdf.setTextColor(45,92,151);pdf.setFontSize(11);pdf.text(`BOOKING  ${booking.PNR}`,margin,48);
      pdf.setTextColor(40,61,90);pdf.setFontSize(15);pdf.text(`${p.fullName} ${p.surname}`,margin,64);
      pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(100,119,143);
      pdf.text(`Ticket Number: ${p.ticketNumber}`,margin,73);
      pdf.text(`Passenger type: ${p.passengerType || "Adult"}`,margin,80);
      pdf.setDrawColor(219,230,244);pdf.line(margin,88,pageW-margin,88);
      pdf.setFont("helvetica","bold");pdf.setFontSize(8);pdf.setTextColor(134,151,174);pdf.text("FROM",margin,101);pdf.text("TO",110,101);
      pdf.setFont("helvetica","bold");pdf.setFontSize(24);pdf.setTextColor(39,70,111);pdf.text(airportCode(flight?.originAirportId),margin,114);pdf.text(airportCode(flight?.destinationAirportId),110,114);
      pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(101,119,141);pdf.text(airportName(flight?.originAirportId),margin,121);pdf.text(airportName(flight?.destinationAirportId),110,121);
      pdf.text(`Departure  ${formatDate(flight?.scheduledDeparture)}  ${formatTime(flight?.scheduledDeparture)}`,margin,137);
      pdf.text(`Arrival  ${formatDate(flight?.scheduledArrival)}  ${formatTime(flight?.scheduledArrival)}`,margin,145);
      pdf.text(`Flight  ${flight?.flightNumber || booking.flightId}`,margin,153);
      pdf.text(`Seat  ${p.seat || "—"}`,margin,161);
      pdf.text(`Fare class  ${p.fareClass || "—"}`,margin,169);
      const allowance=p.baggageAllowance||{};
      pdf.text(`Baggage  ${allowance.checkedKg||0} kg checked (${allowance.model==="shared"?"shared booking":"per passenger"})  ·  ${allowance.cabinKg||0} kg cabin`,margin,177);
      if(p.mealChoice) pdf.text(`Meal  ${p.mealChoice}`,margin,185);
      const qr=await qrDataUrl(booking,p);
      if(qr) {
        pdf.addImage(qr,"PNG",142,93,48,48);
        pdf.setFont("helvetica","bold");pdf.setFontSize(7);pdf.setTextColor(126,143,164);pdf.text("BOARDING PASS QR",166,146,{align:"center"});
      } else {
        const checkedIn = isPassengerCheckedIn(p);
        pdf.setFillColor(244,247,252);pdf.roundedRect(128,99,62,38,3,3,"F");
        pdf.setFont("helvetica","bold");pdf.setFontSize(8);pdf.setTextColor(108,125,148);pdf.text(checkedIn ? "QR PENDING" : "NOT CHECKED IN",159,113,{align:"center"});
        pdf.setFont("helvetica","normal");pdf.setFontSize(6);pdf.text(checkedIn ? "Boarding QR pending" : "QR issued at counter / kiosk",159,122,{align:"center"});
      }
      pdf.setDrawColor(219,230,244);pdf.line(margin,198,pageW-margin,198);
      pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.setTextColor(144,157,176);pdf.text("Booking itinerary only. Not a boarding pass or airport access document.",margin,208);
      pdf.setFont("helvetica","bold");pdf.setTextColor(179,130,64);pdf.text("SIMULATED PAYMENT · CHECK-IN REQUIRED AT AIRPORT",margin,218);
    }
    pdf.save(`Blyns-Airlines-${booking.PNR}-Booking-Itinerary.pdf`);
    setBusy(false);
    toast("Your booking receipt and itinerary are ready.","success");
  } catch(error) {
    setBusy(false);
    toast(`PDF could not be generated: ${errorText(error)}. Use Print / Save as PDF instead.`,"error");
    window.print();
  }
}

function setFormDefaults() {
  $("#departure-date").min=dateInputValue(new Date());
  const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
  $("#departure-date").value=dateInputValue(tomorrow);
}
function bindEvents() {
  document.addEventListener("click",async event=>{
    const viewButton=event.target.closest("[data-view]");
    if(viewButton){showView(viewButton.dataset.view);return;}
    const homeLink=event.target.closest("[data-action=home]");
    if(homeLink){event.preventDefault();showView("home");return;}
    const flightButton=event.target.closest("[data-book-flight]");
    if(flightButton){
      try{setBusy(true,"Preparing your flight","Loading the aircraft seat map and fare options.");await startBooking(flightButton.dataset.bookFlight);setBusy(false);}catch(error){setBusy(false);toast(errorText(error),"error");}
      return;
    }
    const packageCard=event.target.closest("[data-package]");
    if(packageCard){state.booking.packageId=packageCard.dataset.package;state.booking.meals=Array(state.booking.passengerCount).fill("");renderBookingStep();return;}
    const seatMode=event.target.closest("[data-seat-mode]");
    if(seatMode){setSeatMode(seatMode.dataset.seatMode);return;}
    const seatButton=event.target.closest("[data-seat]");
    if(seatButton){selectSeat(seatButton.dataset.seat);return;}
    const activePassenger=event.target.closest("[data-active-passenger]");
    if(activePassenger){state.booking.activePassenger=Number(activePassenger.dataset.activePassenger);renderBookingStep();return;}
    if(event.target.closest("[data-next-step]")){handleNextStep();return;}
    if(event.target.closest("[data-prev-step]")){
      if(state.booking.step===0){await cancelBookingFlow();showView("home");}
      else {state.booking.step=Math.max(0,state.booking.step-1);renderBookingStep();}
      return;
    }
    if(event.target.closest("#complete-booking")){completeBooking();return;}
    const copyButton=event.target.closest("[data-copy-pnr]");
    if(copyButton){try{await navigator.clipboard.writeText(copyButton.dataset.copyPnr);toast("Booking reference copied.","success");}catch{toast(`PNR: ${copyButton.dataset.copyPnr}`);}return;}
  });
  document.addEventListener("keydown",event=>{
    const packageCard=event.target.closest("[data-package]");
    if(packageCard && (event.key==="Enter" || event.key===" ")){event.preventDefault();state.booking.packageId=packageCard.dataset.package;renderBookingStep();}
  });
  document.addEventListener("change",event=>{
    if(event.target.matches("[data-meal-index]")){state.booking.meals[Number(event.target.dataset.mealIndex)]=event.target.value;}
  });
  $("#search-form").addEventListener("submit",async event=>{
    event.preventDefault();
    try{await searchFlights(new FormData(event.currentTarget));}catch(error){toast(errorText(error),"error");}
  });
  $("#swap-airports").addEventListener("click",()=>{
    const origin=$("#origin"),destination=$("#destination");
    const old=origin.value;origin.value=destination.value;destination.value=old;
    origin.dispatchEvent(new Event("change"));destination.dispatchEvent(new Event("change"));
  });
  $("#booking-back").addEventListener("click",async()=>{await cancelBookingFlow();showView("home");});
  $("#lookup-form").addEventListener("submit",async event=>{
    event.preventDefault();
    const pnr=clean($("#lookup-pnr").value).toUpperCase();
    const surname=clean($("#lookup-surname").value);
    if(!pnr||!surname)return;
    setBusy(true,"Looking up your booking","Checking the booking reference and passenger surname.");
    try{
      const result=await lookupBooking(pnr,surname);
      renderManageResult(result);
      toast("Booking found.","success");
    }catch(error){$("#manage-result").innerHTML=emptyState("We couldn't find that booking",errorText(error));}
    finally{setBusy(false);}
  });
  $("#flight-info-airport").addEventListener("change", loadFlightInformation);
  $("#flight-info-date").addEventListener("change", () => state.flightInfo ? renderFlightInformation() : loadFlightInformation());
  $("#flight-info-search").addEventListener("input", () => renderFlightInformation());
  $("#flight-info-refresh").addEventListener("click", loadFlightInformation);
  document.addEventListener("click", event => {
    const tab = event.target.closest("[data-flight-info-tab]");
    if (!tab) return;
    state.flightInfoTab = tab.dataset.flightInfoTab;
    $$("[data-flight-info-tab]").forEach(node => {
      const active = node === tab;
      node.classList.toggle("active", active);
      node.setAttribute("aria-selected", String(active));
    });
    renderFlightInformation();
  });
  $("#menu-toggle").addEventListener("click",()=>{
    const nav=$(".main-nav");const open=nav.classList.toggle("open");$("#menu-toggle").setAttribute("aria-expanded",String(open));
  });
  document.addEventListener("submit",event=>{
    if(event.target.id==="passenger-details-form"){event.preventDefault();submitPassengerDetails(event.target);}
  });
  window.addEventListener("beforeunload",()=>{
    const b=state.booking;
    if(!b?.holds?.length)return;
    // The hold expires automatically after eight minutes if the browser closes unexpectedly.
  });
}
async function cancelBookingFlow() {
  const b=state.booking;
  clearInterval(state.holdTimer);
  if(b){try{await releaseOwnHolds([]);}catch(error){console.warn(error);}}
  sessionStorage.removeItem(SESSION_KEY);
  state.booking=null;
}

function init() {
  setFormDefaults();
  bindEvents();
  loadReferenceData();
}
init();
