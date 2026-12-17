import { db } from "./firebase.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const params = new URLSearchParams(location.search);
const airportFilter = String(params.get("airport") || "").trim().toUpperCase();
const COLLECTIONS = ["airports", "flights", "flightOperations", "terminals", "gates", "counters", "baggageBelts"];
const data = Object.fromEntries(COLLECTIONS.map(name => [name, []]));
const unsubscribers = [];
const ALERT_WINDOW_MS = 12 * 60 * 60 * 1000;
const BASELINE_KEY = "blyns-fids-baseline-v1";
const EVENTS_KEY = "blyns-fids-events-v1";

function readLocalJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}
function saveLocalJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn("FIDS local display cache unavailable", error); }
}
let baseline = readLocalJson(BASELINE_KEY, {});
if (!baseline.__lastSeen || Date.now() - Number(baseline.__lastSeen) > ALERT_WINDOW_MS) baseline = {};
let highlightEvents = readLocalJson(EVENTS_KEY, []).filter(event => Date.now() - Number(event.at || 0) <= ALERT_WINDOW_MS);

function normalize(value) { return String(value || "scheduled").toLowerCase().replace(/_/g, "-").replace(/\s+/g, "-"); }
function label(value) { return String(value || "scheduled").replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()); }
function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}
function findById(rows, id, fields = []) {
  return (rows || []).find(row => row.id === id || fields.some(field => row[field] === id));
}
function getFlight(operation) { return findById(data.flights, operation.flightId, ["flightId"]); }
function getAirport(id) { return findById(data.airports, id, ["airportId"]); }
function getResource(rows, id, fields) { return id ? findById(rows, id, fields) : null; }
function resourceLabel(rows, id, fields) { return getResource(rows, id, fields)?.code || id || "Unassigned"; }
function flightNumber(operation, flight) { return flight?.flightNumber || operation.flightId || "—"; }
function eventIsRecent(event) { return Boolean(event?.at && Date.now() - Number(event.at) <= ALERT_WINDOW_MS); }
function eventsFor(operation, flight) {
  return highlightEvents.filter(event => eventIsRecent(event) && (
    (event.operationId && event.operationId === operation.id) ||
    (event.flightId && event.flightId === operation.flightId && !event.operationId)
  ));
}
function addHighlight(event) {
  const key = `${event.type}:${event.operationId || event.flightId || event.airportId || "network"}`;
  const now = Date.now();
  const previous = highlightEvents.find(item => item.key === key && item.message === event.message && now - item.at < 30000);
  if (previous) return;
  highlightEvents.push({ ...event, key, at: now });
  highlightEvents = highlightEvents.filter(item => now - Number(item.at || 0) <= ALERT_WINDOW_MS);
  saveLocalJson(EVENTS_KEY, highlightEvents);
}
function compareSnapshots(name, rows) {
  if (!baseline.__lastSeen || Date.now() - Number(baseline.__lastSeen) > ALERT_WINDOW_MS) baseline = {};
  if (!Object.prototype.hasOwnProperty.call(baseline, name)) {
    baseline[name] = Object.fromEntries(rows.map(row => [row.id, row]));
    baseline.__lastSeen = Date.now();
    saveLocalJson(BASELINE_KEY, baseline);
    return;
  }
  const previousRows = baseline[name] || {};
  for (const row of rows) {
    const old = previousRows[row.id];
    if (!old) {
      if (name === "flights") addHighlight({ type: "new-flight", flightId: row.flightId || row.id, message: `New flight published: ${row.flightNumber || row.id}` });
      continue;
    }
    if (name === "flights") {
      const number = row.flightNumber || old.flightNumber || row.id;
      if (String(old.status || "") !== String(row.status || "")) {
        const nextStatus = normalize(row.status);
        addHighlight({ type: nextStatus, flightId: row.flightId || row.id, message: `${number} status changed to ${label(nextStatus).toUpperCase()}` });
      }
      if (String(old.scheduledDeparture || "") !== String(row.scheduledDeparture || "") || String(old.scheduledArrival || "") !== String(row.scheduledArrival || "")) {
        addHighlight({ type: "schedule-change", flightId: row.flightId || row.id, message: `${number} schedule updated` });
      }
      if (String(old.originAirportId || "") !== String(row.originAirportId || "") || String(old.destinationAirportId || "") !== String(row.destinationAirportId || "")) {
        addHighlight({ type: "route-change", flightId: row.flightId || row.id, message: `${number} route updated` });
      }
      if (String(old.aircraftId || "") !== String(row.aircraftId || "")) {
        addHighlight({ type: "aircraft-change", flightId: row.flightId || row.id, message: `${number} aircraft assignment updated` });
      }
    }
    if (name === "flightOperations") {
      const number = getFlight(row)?.flightNumber || getFlight(old)?.flightNumber || row.flightId;
      if (String(old.gateId || "") !== String(row.gateId || "") && (old.gateId || row.gateId)) {
        addHighlight({ type: "gate-change", operationId: row.id, flightId: row.flightId, airportId: row.airportId, oldGateId: old.gateId || "", newGateId: row.gateId || "", message: `${number} gate changed` });
      }
      if (String(old.status || "") !== String(row.status || "")) {
        const status = normalize(row.status);
        addHighlight({ type: status === "gate-change" ? "gate-change" : "local-status", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} local status changed to ${label(status).toUpperCase()}` });
      }
      const oldEstimate = row.operationType === "departure" ? old.estimatedDeparture : old.estimatedArrival;
      const newEstimate = row.operationType === "departure" ? row.estimatedDeparture : row.estimatedArrival;
      if (String(oldEstimate || "") !== String(newEstimate || "")) {
        addHighlight({ type: "time-change", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} estimated time updated` });
      }
      if (JSON.stringify(old.counterIds || []) !== JSON.stringify(row.counterIds || [])) {
        addHighlight({ type: "counter-change", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} check-in counter assignment updated` });
      }
      if (String(old.beltId || "") !== String(row.beltId || "")) {
        addHighlight({ type: "belt-change", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} baggage belt assignment updated` });
      }
    }
  }
  baseline[name] = Object.fromEntries(rows.map(row => [row.id, row]));
  baseline.__lastSeen = Date.now();
  saveLocalJson(BASELINE_KEY, baseline);
}
function eventMessage(event) {
  if (event.type === "gate-change") {
    const oldGate = resourceLabel(data.gates, event.oldGateId, ["gateId"]);
    const newGate = resourceLabel(data.gates, event.newGateId, ["gateId"]);
    return `${event.message}: ${oldGate} → ${newGate}`;
  }
  return event.message;
}
function effectiveStatus(operation, flight) {
  const airlineStatus = normalize(flight?.status || "scheduled");
  const localStatus = normalize(operation.status || "scheduled");
  const recentGateChange = eventsFor(operation, flight).some(event => event.type === "gate-change");
  if (airlineStatus === "cancelled") return "cancelled";
  if (airlineStatus === "delayed" || localStatus === "delayed") return "delayed";
  if (recentGateChange || localStatus === "gate-change") return "gate-change";
  if (localStatus !== "scheduled") return localStatus;
  return airlineStatus;
}
function alertFor(operation, flight, status) {
  const events = eventsFor(operation, flight);
  if (status === "cancelled") return { type: "cancelled", message: `${flightNumber(operation, flight)} CANCELLED` };
  if (status === "delayed") return { type: "delayed", message: `${flightNumber(operation, flight)} DELAYED · Check updated time` };
  if (status === "gate-change") return { type: "gate-change", message: events.find(event => event.type === "gate-change") ? eventMessage(events.find(event => event.type === "gate-change")) : `${flightNumber(operation, flight)} GATE CHANGE` };
  if (events.length) return { type: "update", message: eventMessage(events[events.length - 1]) };
  if (status === "boarding") return { type: "boarding", message: `${flightNumber(operation, flight)} BOARDING` };
  if (status === "scheduled") return { type: "scheduled", message: `${flightNumber(operation, flight)} SCHEDULED` };
  return { type: status, message: `${flightNumber(operation, flight)} ${label(status).toUpperCase()}` };
}
function routeText(operation, flight) {
  const fromId = flight?.originAirportId || "";
  const toId = flight?.destinationAirportId || "";
  const from = getAirport(fromId)?.code || fromId || "—";
  const to = getAirport(toId)?.code || toId || "—";
  return `${from} → ${to}`;
}
function details(operation, flight) {
  const isDeparture = operation.operationType === "departure";
  const gate = getResource(data.gates, operation.gateId, ["gateId"]);
  const terminal = getResource(data.terminals, gate?.terminalId, ["terminalId"]);
  const counters = (operation.counterIds || []).map(id => getResource(data.counters, id, ["counterId"])?.code).filter(Boolean);
  const belt = getResource(data.baggageBelts, operation.beltId, ["beltId"]);
  const scheduled = isDeparture ? flight?.scheduledDeparture : flight?.scheduledArrival;
  const estimated = isDeparture ? (operation.estimatedDeparture || scheduled) : (operation.estimatedArrival || scheduled);
  const airlineStatus = normalize(flight?.status || "scheduled");
  const localStatus = normalize(operation.status || "scheduled");
  const status = effectiveStatus(operation, flight);
  const alert = alertFor(operation, flight, status);
  const highlights = eventsFor(operation, flight);
  return {
    isDeparture, status, airlineStatus, localStatus, alert,
    updated: highlights.length > 0,
    updateMessages: highlights.map(eventMessage),
    flightNumber: flightNumber(operation, flight),
    route: routeText(operation, flight),
    scheduled, estimated,
    gate: gate?.code || operation.gateId || "—",
    terminal: terminal?.code || terminal?.name || "—",
    counters: counters.join(", ") || "—",
    belt: belt?.code || operation.beltId || "—"
  };
}
function rowHtml(operation, flight) {
  const d = details(operation, flight);
  const isAlert = ["cancelled", "delayed", "gate-change"].includes(d.status) || d.updated;
  const statusClass = esc(d.status);
  const facility = d.isDeparture
    ? `<span class="facility-main">${esc(d.gate)}</span><span class="facility-sub">${esc(d.terminal)} · CTR ${esc(d.counters)}</span>`
    : `<span class="facility-main">${esc(d.belt)}</span><span class="facility-sub">${esc(d.terminal)} · Gate ${esc(d.gate)}</span>`;
  return `<tr class="${isAlert ? `alert-row ${statusClass}` : ""}"><td class="flight-cell"><strong>${esc(d.flightNumber)}</strong><span>${esc(operation.flightId)}</span></td><td class="route-cell">${esc(d.route)}</td><td><span class="time-main">${esc(formatTime(d.estimated))}</span><span class="time-sub">STD/STA ${esc(formatTime(d.scheduled))}</span></td><td>${facility}</td><td><span class="status-pill ${statusClass}">${esc(label(d.status))}</span><span class="status-details">AIRLINE ${esc(label(d.airlineStatus))} · LOCAL ${esc(label(d.localStatus))}</span>${d.updated ? `<span class="update-flag">● IMPORTANT UPDATE</span><span class="update-detail">${esc(d.updateMessages.join(" · "))}</span>` : ""}</td></tr>`;
}
function boardHtml(airport, operations, type) {
  const rows = operations.filter(operation => operation.operationType === type).sort((a, b) => {
    const fa = getFlight(a), fb = getFlight(b);
    const dateA = type === "departure" ? fa?.scheduledDeparture : fa?.scheduledArrival;
    const dateB = type === "departure" ? fb?.scheduledDeparture : fb?.scheduledArrival;
    return String(dateA || "").localeCompare(String(dateB || ""));
  });
  const title = type === "departure" ? "DEPARTURES" : "ARRIVALS";
  const body = rows.length ? rows.map(operation => rowHtml(operation, getFlight(operation))).join("") : `<tr><td colspan="5"><div class="empty-board">NO ${title} AVAILABLE</div></td></tr>`;
  return `<section class="board"><div class="board-head"><span class="board-title ${type}">${title}</span><span class="board-count">${rows.length} FLIGHT${rows.length === 1 ? "" : "S"}</span></div><div class="table-scroll"><table><thead><tr><th>FLIGHT</th><th>ROUTE</th><th>TIME / ESTIMATE</th><th>${type === "departure" ? "GATE / CHECK-IN" : "BELT / GATE"}</th><th>STATUS</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
}
function renderTicker() {
  const messages = [];
  for (const operation of data.flightOperations) {
    const flight = getFlight(operation);
    const status = effectiveStatus(operation, flight);
    const alert = alertFor(operation, flight, status);
    const airport = getAirport(operation.airportId);
    const route = routeText(operation, flight);
    const prefix = operation.operationType === "departure" ? "DEPARTURE" : "ARRIVAL";
    const extra = alert.type === "scheduled" ? `${prefix} · ` : `${alert.type.replace(/-/g, " ").toUpperCase()} · ${prefix} · `;
    const text = `${extra}${alert.message} · ${airport?.code || operation.airportId || "AIRPORT"} · ${route}`;
    if (!messages.includes(text)) messages.push(text);
  }
  for (const event of highlightEvents.filter(eventIsRecent)) {
    const flight = data.flights.find(row => (row.flightId || row.id) === event.flightId);
    const airport = getAirport(event.airportId || flight?.originAirportId);
    const text = `IMPORTANT UPDATE · ${eventMessage(event)} · ${flight?.flightNumber || event.flightId || "FLIGHT"} · ${airport?.code || "AIRPORT"}`;
    if (!messages.includes(text)) messages.push(text);
  }
  const content = messages.length ? messages : ["WELCOME TO BLYNS AIRLINES · PLEASE CHECK THIS DISPLAY FOR FLIGHT INFORMATION"];
  const segment = content.map(message => {
    const type = /CANCELLED/.test(message) ? "cancelled" : /DELAYED/.test(message) ? "delayed" : /GATE CHANGE/.test(message) ? "gate-change" : "";
    return `<span class="ticker-item ${type}"><b>${esc(message.split(" · ")[0])}</b> ${esc(message.includes(" · ") ? message.split(" · ").slice(1).join(" · ") : "")}</span>`;
  }).join("");
  $("#ticker-track").innerHTML = `${segment}${segment}`;
}
function render() {
  const airports = data.airports.filter(airport => !airportFilter || String(airport.code || airport.airportId || airport.id).toUpperCase() === airportFilter || String(airport.airportId || airport.id).toUpperCase() === airportFilter);
  $("#scope-label").textContent = airportFilter ? `${airportFilter} · Arrivals and departures · Live operational information` : "All airports · Arrivals and departures · Live operational information";
  if (!airports.length) {
    $("#airport-boards").innerHTML = `<div class="loading-card">${airportFilter ? `Airport ${esc(airportFilter)} not found.` : "No airport has been registered yet."}</div>`;
    renderTicker();
    return;
  }
  const sections = airports.map(airport => {
    const airportId = airport.airportId || airport.id;
    const ops = data.flightOperations.filter(operation => operation.airportId === airportId);
    const departures = ops.filter(operation => operation.operationType === "departure").length;
    const arrivals = ops.filter(operation => operation.operationType === "arrival").length;
    return `<section class="airport-section"><div class="airport-head"><div class="airport-id"><div class="airport-code">${esc(airport.code || airportId)}</div><div><div class="airport-name">${esc(airport.name || "Blyns Airport")}</div><div class="airport-location">${esc(airport.location || "Blyns Airlines Airport Network")}</div></div></div><div class="airport-totals"><span class="total-chip">${departures} DEPARTURES</span><span class="total-chip">${arrivals} ARRIVALS</span></div></div><div class="boards-grid">${boardHtml(airport, ops, "departure")}${boardHtml(airport, ops, "arrival")}</div></section>`;
  });
  $("#airport-boards").innerHTML = sections.join("");
  renderTicker();
  $("#last-updated").textContent = `UPDATED ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date())}`;
}
function setConnectionError(error) {
  const node = $("#connection-alert");
  node.classList.remove("hidden");
  node.textContent = `Firestore connection issue: ${error?.message || "Unable to read flight information."}`;
}
function start() {
  $("#clock").textContent = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
  setInterval(() => {
    $("#clock").textContent = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
  }, 1000);
  setInterval(() => {
    if (!baseline.__lastSeen || Date.now() - Number(baseline.__lastSeen) > ALERT_WINDOW_MS) baseline = {};
    baseline.__lastSeen = Date.now();
    saveLocalJson(BASELINE_KEY, baseline);
  }, 60000);
  for (const name of COLLECTIONS) {
    const unsubscribe = onSnapshot(collection(db, name), snapshot => {
      const rows = snapshot.docs.map(document => ({ ...document.data(), id: document.id }));
      if (name === "flights" || name === "flightOperations") compareSnapshots(name, rows);
      data[name] = rows;
      highlightEvents = highlightEvents.filter(eventIsRecent);
      saveLocalJson(EVENTS_KEY, highlightEvents);
      $("#connection-alert").classList.add("hidden");
      render();
    }, setConnectionError);
    unsubscribers.push(unsubscribe);
  }
  window.addEventListener("beforeunload", () => unsubscribers.forEach(unsubscribe => unsubscribe()));
}
start();
