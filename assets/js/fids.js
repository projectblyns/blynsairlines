import { db } from "./firebase.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const params = new URLSearchParams(location.search);
const view = document.body.dataset.view || "combined";
const COLLECTIONS = ["airports", "flights", "flightOperations", "terminals", "gates", "counters", "baggageBelts"];
const data = Object.fromEntries(COLLECTIONS.map(name => [name, []]));
const unsubscribers = [];
const ALERT_WINDOW_MS = 12 * 60 * 60 * 1000;
const BASELINE_KEY = "blyns-fids-baseline-v1";
const EVENTS_KEY = "blyns-fids-events-v1";
const AIRPORT_KEY = "blyns-fids-airport-v1";
let selectedAirportId = "";
let airportSelectionReady = false;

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

function normalize(value) {
  const normalized = String(value ?? "").trim().toLowerCase().replace(/_/g, "-").replace(/\s+/g, "-");
  if (["cancel", "canceled", "cancellation"].includes(normalized)) return "cancelled";
  if (["gatechanged", "gate-changed", "gatechange"].includes(normalized)) return "gate-change";
  return normalized || "unknown";
}
function label(value) { return String(value || "unknown").replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()); }
function isFidsVisible(operation) {
  const value = operation?.showOnFids;
  return value !== false && value !== 0 && String(value).toLowerCase() !== "false";
}
function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === "function") {
    try { const date = value.toDate(); return Number.isNaN(date.getTime()) ? null : date; } catch { return null; }
  }
  if (typeof value === "object" && typeof value.seconds === "number") return new Date(value.seconds * 1000);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function formatClock(value) {
  const date = toDate(value);
  return date ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date) : "—";
}
function formatDateTag(value) {
  const date = toDate(value);
  return date ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(date).toUpperCase() : "";
}
function sameMoment(a, b) {
  const da = toDate(a), db = toDate(b);
  return da && db ? Math.abs(da.getTime() - db.getTime()) < 60000 : String(a || "") === String(b || "");
}
function timeHtml(estimated, scheduled, kind) {
  const main = estimated || scheduled;
  const date = formatDateTag(main);
  const hasEstimateDifference = estimated && scheduled && !sameMoment(estimated, scheduled);
  const sub = hasEstimateDifference
    ? `${date} · ${kind} <span class="scheduled-note">SCHED ${esc(formatClock(scheduled))}</span>`
    : `${date} · ${kind}`;
  return `<div class="time-cell"><strong>${esc(formatClock(main))}</strong><small>${esc(sub.split(" · ")[0])} · ${kind}${hasEstimateDifference ? ` <span class="scheduled-note">SCHED ${esc(formatClock(scheduled))}</span>` : ""}</small></div>`;
}
function findById(rows, id, fields = []) {
  if (id === undefined || id === null || id === "") return null;
  const key = String(id);
  return (rows || []).find(row => String(row.id ?? "") === key || fields.some(field => String(row[field] ?? "") === key)) || null;
}
function getFlight(operation) {
  const reference = String(operation?.flightId || "").trim();
  if (!reference) return null;

  // Normal relationship: flightOperations.flightId -> flights document ID / flightId.
  const exact = findById(data.flights, reference, ["flightId"]);
  if (exact) return exact;

  // Legacy recovery: earlier records may have stored aircraftId in flightId.
  // Resolve only when airport + operation time identify one unambiguous flight.
  const legacyCandidates = data.flights.filter(flight => String(flight.aircraftId || "") === reference);
  if (!legacyCandidates.length) return null;

  const airportId = String(operation.airportId || "");
  const airportCandidates = legacyCandidates.filter(flight => {
    if (operation.operationType === "departure") return String(flight.originAirportId || "") === airportId;
    if (operation.operationType === "arrival") return String(flight.destinationAirportId || "") === airportId;
    return true;
  });
  const scopedCandidates = airportId ? airportCandidates : legacyCandidates;
  if (!scopedCandidates.length) return null;
  if (scopedCandidates.length === 1) return scopedCandidates[0];

  const estimatedValue = operation.operationType === "departure" ? operation.estimatedDeparture : operation.estimatedArrival;
  const estimatedDate = toDate(estimatedValue);
  if (estimatedDate) {
    const timedCandidates = scopedCandidates.filter(flight => {
      const scheduledValue = operation.operationType === "departure" ? flight.scheduledDeparture : flight.scheduledArrival;
      const scheduledDate = toDate(scheduledValue);
      return scheduledDate && Math.abs(scheduledDate.getTime() - estimatedDate.getTime()) <= 36 * 60 * 60 * 1000;
    });
    if (timedCandidates.length === 1) return timedCandidates[0];
  }

  const explicitNumber = String(operation.flightNumber || operation.flightNo || "").trim().toUpperCase();
  if (explicitNumber) {
    const numberCandidates = scopedCandidates.filter(flight => String(flight.flightNumber || "").trim().toUpperCase() === explicitNumber);
    if (numberCandidates.length === 1) return numberCandidates[0];
  }
  return null;
}
function getAirport(id) { return findById(data.airports, id, ["airportId"]); }
function getResource(rows, id, fields) { return id ? findById(rows, id, fields) : null; }
function resourceLabel(rows, id, fields) { return getResource(rows, id, fields)?.code || id || "—"; }
function airportIdOf(airport) { return airport?.airportId || airport?.id || ""; }
function airportCode(airport) { return airport?.code || airportIdOf(airport) || "—"; }
function flightNumber(operation, flight) { return flight?.flightNumber || operation?.flightNumber || operation?.flightNo || operation?.flightId || "—"; }
function eventIsRecent(event) { return Boolean(event?.at && Date.now() - Number(event.at) <= ALERT_WINDOW_MS); }
function eventsFor(operation, flight) {
  const linkedFlight = flight || getFlight(operation);
  const flightKeys = new Set([
    operation?.flightId,
    linkedFlight?.id,
    linkedFlight?.flightId
  ].filter(Boolean).map(String));
  return highlightEvents.filter(event => eventIsRecent(event) && (
    (event.operationId && String(event.operationId) === String(operation.id || operation.operationId || "")) ||
    (event.flightId && flightKeys.has(String(event.flightId)) && !event.operationId)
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
      const currentFlight = getFlight(row);
      const previousFlight = getFlight(old);
      const number = currentFlight?.flightNumber || previousFlight?.flightNumber || row.flightId;
      if (String(old.gateId || "") !== String(row.gateId || "") && (old.gateId || row.gateId)) {
        addHighlight({ type: "gate-change", operationId: row.id, flightId: row.flightId, airportId: row.airportId, oldGateId: old.gateId || "", newGateId: row.gateId || "", message: `${number} gate changed` });
      }
      if (String(old.status || "") !== String(row.status || "")) {
        const status = normalize(row.status);
        addHighlight({ type: status === "gate-change" ? "gate-change" : "local-status", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} local status changed to ${label(status).toUpperCase()}` });
      }
      // Hidden operations stay hidden and do not publish an update on the public board.
      // When an operation is shown again, notify passengers that it has returned to FIDS.
      if (!isFidsVisible(old) && isFidsVisible(row)) {
        addHighlight({ type: "fids-visible", operationId: row.id, flightId: row.flightId, airportId: row.airportId, message: `${number} information restored to FIDS` });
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
  const airlineStatus = flight ? normalize(flight.status || "unknown") : "unknown";
  const localStatus = normalize(operation.status || "scheduled");
  const recentGateChange = eventsFor(operation, flight).some(event => event.type === "gate-change");

  // Airline cancellation is authoritative; Airport can also locally cancel an operation.
  // Cancellation must not be hidden by a simultaneous Airline Delayed status.
  if (airlineStatus === "cancelled" || localStatus === "cancelled") return "cancelled";
  if (airlineStatus === "delayed" || localStatus === "delayed") return "delayed";
  if (recentGateChange || localStatus === "gate-change") return "gate-change";
  if (localStatus !== "scheduled") return localStatus;
  return airlineStatus;
}
function alertFor(operation, flight, status) {
  const events = eventsFor(operation, flight);
  if (status === "cancelled") return { type: "cancelled", message: `${flightNumber(operation, flight)} CANCELLED` };
  if (status === "delayed") return { type: "delayed", message: `${flightNumber(operation, flight)} DELAYED · Check updated time` };
  if (status === "gate-change") {
    const event = events.find(item => item.type === "gate-change");
    return { type: "gate-change", message: event ? eventMessage(event) : `${flightNumber(operation, flight)} GATE CHANGE` };
  }
  if (events.length) return { type: "update", message: eventMessage(events[events.length - 1]) };
  if (status === "boarding") return { type: "boarding", message: `${flightNumber(operation, flight)} BOARDING` };
  if (status === "scheduled") return { type: "scheduled", message: `${flightNumber(operation, flight)} SCHEDULED` };
  if (status === "unknown") return { type: "unknown", message: `${flightNumber(operation, flight)} FLIGHT STATUS UNAVAILABLE` };
  return { type: status, message: `${flightNumber(operation, flight)} ${label(status).toUpperCase()}` };
}
function routeAirportCode(id) { return airportCode(getAirport(id)); }
function details(operation, flight) {
  const isDeparture = operation.operationType === "departure";
  const gate = getResource(data.gates, operation.gateId, ["gateId"]);
  const belt = getResource(data.baggageBelts, operation.beltId, ["beltId"]);
  const facility = isDeparture ? gate : belt;
  const terminal = getResource(data.terminals, facility?.terminalId, ["terminalId"]);
  const counters = (operation.counterIds || []).map(id => getResource(data.counters, id, ["counterId"])?.code).filter(Boolean);
  const scheduled = isDeparture ? flight?.scheduledDeparture : flight?.scheduledArrival;
  const estimated = isDeparture ? (operation.estimatedDeparture || scheduled) : (operation.estimatedArrival || scheduled);
  const airlineStatus = flight ? normalize(flight.status || "unknown") : "unknown";
  const localStatus = normalize(operation.status || "scheduled");
  const status = effectiveStatus(operation, flight);
  const alert = alertFor(operation, flight, status);
  const highlights = eventsFor(operation, flight);
  return {
    isDeparture, status, airlineStatus, localStatus, alert,
    updated: highlights.length > 0,
    updateMessages: highlights.map(eventMessage),
    flightNumber: flightNumber(operation, flight),
    otherAirport: isDeparture ? routeAirportCode(flight?.destinationAirportId) : routeAirportCode(flight?.originAirportId),
    scheduled, estimated,
    gate: gate?.code || operation.gateId || "—",
    terminal: terminal?.code || terminal?.name || "",
    counters: counters.join(", ") || "—",
    belt: belt?.code || operation.beltId || "—"
  };
}
function rowHtml(operation, flight) {
  const d = details(operation, flight);
  const isPriority = ["cancelled", "delayed", "gate-change"].includes(d.status);
  const statusClass = esc(d.status);
  const rowClasses = ["flight-row"];
  if (isPriority) rowClasses.push("alert-row", statusClass);
  if (d.updated) rowClasses.push("important-update");
  const time = timeHtml(d.estimated, d.scheduled, d.isDeparture ? "ETD" : "ETA");
  const updateTitle = d.updated ? ` title="Important flight update: ${esc(d.updateMessages.join(" · "))}"` : "";
  if (d.isDeparture) {
    return `<tr class="${rowClasses.join(" ")}"${updateTitle}>
      <td class="flight-cell"><strong title="${esc(d.flightNumber)}">${esc(d.flightNumber)}</strong></td>
      <td class="route-cell" title="${esc(d.otherAirport)}">${esc(d.otherAirport)}</td>
      <td>${time}</td>
      <td class="facility-cell"><strong title="${esc(d.gate)}">${esc(d.gate)}</strong>${d.terminal ? `<small>${esc(d.terminal)}</small>` : ""}</td>
      <td class="facility-cell counter-cell"><strong title="${esc(d.counters)}">${esc(d.counters)}</strong></td>
      <td class="status-cell"><span class="status-pill ${statusClass}">${esc(label(d.status))}</span></td>
    </tr>`;
  }
  return `<tr class="${rowClasses.join(" ")}"${updateTitle}>
    <td class="flight-cell"><strong title="${esc(d.flightNumber)}">${esc(d.flightNumber)}</strong></td>
    <td class="route-cell" title="${esc(d.otherAirport)}">${esc(d.otherAirport)}</td>
    <td>${time}</td>
    <td class="facility-cell"><strong title="${esc(d.belt)}">${esc(d.belt)}</strong>${d.terminal ? `<small>${esc(d.terminal)}</small>` : ""}</td>
    <td class="status-cell"><span class="status-pill ${statusClass}">${esc(label(d.status))}</span></td>
  </tr>`;
}
function sortOperations(operations, type) {
  return [...operations].filter(operation => isFidsVisible(operation) && operation.operationType === type).sort((a, b) => {
    const fa = getFlight(a), fb = getFlight(b);
    const dateA = type === "departure" ? (a.estimatedDeparture || fa?.scheduledDeparture) : (a.estimatedArrival || fa?.scheduledArrival);
    const dateB = type === "departure" ? (b.estimatedDeparture || fb?.scheduledDeparture) : (b.estimatedArrival || fb?.scheduledArrival);
    const timeA = toDate(dateA)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const timeB = toDate(dateB)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return timeA - timeB;
  });
}
function boardHtml(operations, type) {
  const rows = sortOperations(operations, type);
  const title = type === "departure" ? "DEPARTURES" : "ARRIVALS";
  const countText = `${rows.length} FLIGHT${rows.length === 1 ? "" : "S"}`;
  if (type === "departure") {
    const body = rows.length
      ? rows.map(operation => rowHtml(operation, getFlight(operation))).join("")
      : `<tr class="empty-row"><td colspan="6"><div class="empty-board">NO DEPARTURES AVAILABLE</div></td></tr>`;
    return `<section class="board departure-board" data-board-type="departure">
      <div class="board-head"><span class="board-title departure">${title}</span><span class="board-count">${countText}</span></div>
      <div class="table-viewport"><table class="fids-table">
        <colgroup><col style="width:17%"><col style="width:12%"><col style="width:17%"><col style="width:13%"><col style="width:17%"><col style="width:24%"></colgroup>
        <thead><tr><th>FLIGHT</th><th>TO</th><th>TIME</th><th>GATE</th><th>CHECK-IN</th><th>STATUS</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
    </section>`;
  }
  const body = rows.length
    ? rows.map(operation => rowHtml(operation, getFlight(operation))).join("")
    : `<tr class="empty-row"><td colspan="5"><div class="empty-board">NO ARRIVALS AVAILABLE</div></td></tr>`;
  return `<section class="board arrival-board" data-board-type="arrival">
    <div class="board-head"><span class="board-title arrival">${title}</span><span class="board-count">${countText}</span></div>
    <div class="table-viewport"><table class="fids-table">
      <colgroup><col style="width:20%"><col style="width:14%"><col style="width:20%"><col style="width:20%"><col style="width:26%"></colgroup>
      <thead><tr><th>FLIGHT</th><th>FROM</th><th>TIME</th><th>BAGGAGE</th><th>STATUS</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
  </section>`;
}

const boardPages = Object.create(null);
let mobileBoardIndex = 0;
const MOBILE_BOARD_QUERY = "(max-width: 900px)";
function isMobileCombined() {
  return view === "combined" && window.matchMedia(MOBILE_BOARD_QUERY).matches;
}
function syncMobileBoards() {
  const container = $("#airport-boards");
  const boards = [...container.querySelectorAll(".board")];
  const mobileMode = isMobileCombined() && boards.length > 1;
  container.classList.toggle("mobile-rotating", mobileMode);
  if (mobileMode) {
    mobileBoardIndex %= boards.length;
    boards.forEach((board, index) => board.classList.toggle("mobile-active", index === mobileBoardIndex));
  } else {
    boards.forEach(board => board.classList.remove("mobile-active"));
  }
}
function updateBoardPagination(board) {
  const type = board.dataset.boardType;
  const rows = [...board.querySelectorAll("tbody tr.flight-row")];
  const countNode = board.querySelector(".board-count");
  const viewport = board.querySelector(".table-viewport");
  const heading = board.querySelector("thead");
  if (!type || !countNode || !viewport || !heading || !viewport.clientHeight) return;

  board.classList.toggle("dense", rows.length > 8);
  board.classList.toggle("ultra-dense", rows.length > 16);
  const sample = rows.find(row => !row.hidden) || rows[0];
  const measuredRowHeight = sample?.getBoundingClientRect().height || 0;
  const rowHeight = Math.max(36, measuredRowHeight || (window.innerWidth <= 540 ? 44 : 58));
  const usableHeight = Math.max(rowHeight, viewport.clientHeight - heading.getBoundingClientRect().height - 2);
  const pageSize = Math.max(1, Math.floor(usableHeight / rowHeight));
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const state = boardPages[type] || { page: 0 };
  state.page = Math.min(state.page, pageCount - 1);
  state.pageSize = pageSize;
  state.pageCount = pageCount;
  boardPages[type] = state;

  const first = state.page * pageSize;
  const last = first + pageSize;
  rows.forEach((row, index) => { row.hidden = index < first || index >= last; });
  const total = rows.length;
  countNode.textContent = `${total} FLIGHT${total === 1 ? "" : "S"}${pageCount > 1 ? ` · ${state.page + 1}/${pageCount}` : ""}`;
}
function updateBoardPaginations() {
  syncMobileBoards();
  document.querySelectorAll("#airport-boards .board").forEach(updateBoardPagination);
}
function advanceBoardPages() {
  document.querySelectorAll("#airport-boards .board").forEach(board => {
    const state = boardPages[board.dataset.boardType];
    if (!state || state.pageCount < 2 || !board.querySelector(".table-viewport")?.clientHeight) return;
    state.page = (state.page + 1) % state.pageCount;
    updateBoardPagination(board);
  });
}
function advanceMobileBoard() {
  if (!isMobileCombined()) return;
  const container = $("#airport-boards");
  const boards = [...container.querySelectorAll(".board")];
  if (boards.length < 2) return;
  mobileBoardIndex = (mobileBoardIndex + 1) % boards.length;
  syncMobileBoards();
  requestAnimationFrame(updateBoardPaginations);
}
function renderTicker(operations) {
  const messages = [];
  for (const operation of operations) {
    const flight = getFlight(operation);
    const status = effectiveStatus(operation, flight);
    const d = details(operation, flight);
    const prefix = operation.operationType === "departure" ? "DEPARTURE" : "ARRIVAL";
    const routePart = `${prefix} · ${d.flightNumber} · ${d.otherAirport}`;
    const statusText = status === "scheduled" ? "SCHEDULED" : label(status).toUpperCase();
    let extra = "";
    if (operation.operationType === "departure") extra = ` · GATE ${d.gate} · CHECK-IN ${d.counters}`;
    else extra = ` · BELT ${d.belt}`;
    const message = `${routePart} · ${statusText}${extra}`;
    if (!messages.includes(message)) messages.push(message);
  }
  const visibleOperationIds = new Set(operations.map(operation => String(operation.id || operation.operationId || "")));
  const visibleFlightIds = new Set();
  for (const operation of operations) {
    visibleFlightIds.add(String(operation.flightId || ""));
    const linked = getFlight(operation);
    if (linked) {
      visibleFlightIds.add(String(linked.id || ""));
      visibleFlightIds.add(String(linked.flightId || ""));
    }
  }
  for (const event of highlightEvents.filter(eventIsRecent)) {
    if (event.airportId && String(event.airportId) !== String(selectedAirportId)) continue;
    // Operation-level messages are shown only while that operation is enabled on FIDS.
    if (event.operationId && !visibleOperationIds.has(String(event.operationId))) continue;
    // Flight-level messages are shown only if at least one visible operation for this airport exists.
    if (!event.operationId && event.flightId && !visibleFlightIds.has(String(event.flightId))) continue;
    const message = `IMPORTANT UPDATE · ${eventMessage(event)}`;
    if (!messages.includes(message)) messages.push(message);
  }
  const content = messages.length ? messages : ["WELCOME TO BLYNS AIRLINES · PLEASE CHECK THIS DISPLAY FOR FLIGHT INFORMATION"];
  const segment = content.map(message => {
    const type = /CANCELLED/.test(message) ? "cancelled" : /DELAYED/.test(message) ? "delayed" : /GATE CHANGE/.test(message) ? "gate-change" : /BOARDING/.test(message) ? "boarding" : "";
    const first = message.split(" · ")[0];
    const rest = message.includes(" · ") ? message.split(" · ").slice(1).join(" · ") : "";
    return `<span class="ticker-item ${type}"><b>${esc(first)}</b><span>${esc(rest)}</span></span>`;
  }).join("");
  const track = $("#ticker-track");
  track.innerHTML = `${segment}${segment}`;
}
function matchAirport(query, airports) {
  const needle = String(query || "").trim().toUpperCase();
  if (!needle) return null;
  return airports.find(airport => String(airport.code || "").toUpperCase() === needle || String(airportIdOf(airport)).toUpperCase() === needle) || null;
}
function syncAirportUrl(airport) {
  const url = new URL(location.href);
  url.searchParams.set("airport", airport.code || airportIdOf(airport));
  history.replaceState({}, "", url);
}
function populateAirportSelector() {
  const select = $("#airport-select");
  const airports = [...data.airports].sort((a, b) => airportCode(a).localeCompare(airportCode(b)));
  if (!airports.length) {
    select.innerHTML = `<option value="">No airports available</option>`;
    selectedAirportId = "";
    airportSelectionReady = true;
    return;
  }
  const urlAirport = matchAirport(params.get("airport"), airports);
  const savedAirport = matchAirport(readSavedAirport(), airports);
  const existing = airports.find(airport => airportIdOf(airport) === selectedAirportId);
  const chosen = existing || urlAirport || savedAirport || airports[0];
  selectedAirportId = airportIdOf(chosen);
  select.innerHTML = airports.map(airport => {
    const id = airportIdOf(airport);
    return `<option value="${esc(id)}">${esc(airportCode(airport))} — ${esc(airport.name || "Airport")}</option>`;
  }).join("");
  select.value = selectedAirportId;
  if (!airportSelectionReady) {
    airportSelectionReady = true;
    saveLocalJson(AIRPORT_KEY, selectedAirportId);
    if (!params.get("airport") || !urlAirport) syncAirportUrl(chosen);
  }
}
function readSavedAirport() {
  try { return localStorage.getItem(AIRPORT_KEY) || ""; } catch { return ""; }
}
function setSelectedAirport(id) {
  const airport = data.airports.find(row => airportIdOf(row) === id);
  if (!airport) return;
  selectedAirportId = id;
  try { localStorage.setItem(AIRPORT_KEY, id); } catch (error) { console.warn("FIDS airport preference unavailable", error); }
  syncAirportUrl(airport);
  render();
}
function updateClock() {
  $("#clock").textContent = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
}
function render() {
  const airport = data.airports.find(row => airportIdOf(row) === selectedAirportId);
  const container = $("#airport-boards");
  if (!airport) {
    container.innerHTML = `<div class="loading-card">${data.airports.length ? "Choose an airport from the selector." : "No airport has been registered yet."}</div>`;
    $("#airport-heading").innerHTML = `<span class="airport-name">${data.airports.length ? "Select airport" : "No airport available"}</span><span class="airport-code">---</span>`;
    renderTicker([]);
    return;
  }
  const airportOps = data.flightOperations.filter(operation => String(operation.airportId || "") === String(selectedAirportId) && isFidsVisible(operation));
  $("#airport-heading").innerHTML = `<span class="airport-name">${esc(airport.name || "Blyns Airport")}</span><span class="airport-code">${esc(airportCode(airport))}</span>`;
  if (view === "departures") {
    container.innerHTML = boardHtml(airportOps, "departure");
  } else if (view === "arrivals") {
    container.innerHTML = boardHtml(airportOps, "arrival");
  } else {
    container.innerHTML = `${boardHtml(airportOps, "departure")}${boardHtml(airportOps, "arrival")}`;
  }
  renderTicker(airportOps);
  requestAnimationFrame(updateBoardPaginations);
}
function setConnectionError(error) {
  const node = $("#connection-alert");
  node.classList.remove("hidden");
  node.textContent = `Firestore connection issue: ${error?.message || "Unable to read flight information."}`;
}
function start() {
  updateClock();
  setInterval(updateClock, 1000);
  setInterval(() => {
    if (!baseline.__lastSeen || Date.now() - Number(baseline.__lastSeen) > ALERT_WINDOW_MS) baseline = {};
    baseline.__lastSeen = Date.now();
    saveLocalJson(BASELINE_KEY, baseline);
    highlightEvents = highlightEvents.filter(eventIsRecent);
    saveLocalJson(EVENTS_KEY, highlightEvents);
  }, 60000);

  $("#airport-select").addEventListener("change", event => setSelectedAirport(event.target.value));
  window.addEventListener("resize", () => requestAnimationFrame(updateBoardPaginations));
  setInterval(advanceBoardPages, 8500);
  setInterval(advanceMobileBoard, 12000);

  for (const name of COLLECTIONS) {
    const unsubscribe = onSnapshot(collection(db, name), snapshot => {
      const rows = snapshot.docs.map(document => ({ ...document.data(), id: document.id }));
      if (name === "flights" || name === "flightOperations") compareSnapshots(name, rows);
      data[name] = rows;
      if (name === "airports") populateAirportSelector();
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
