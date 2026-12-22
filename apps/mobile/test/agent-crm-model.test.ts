import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_CRM_STATE,
  addBooking,
  addClient,
  formatBookingTime,
  moveClientStage,
  nextClientStage,
  parseCrmState,
  removeBooking,
  removeClient,
  stageLabel,
  updateBookingStatus,
} from "../src/agent-crm-model.ts";

test("CRM stages are ordered Leads, Potential Clients, Active Clients", () => {
  assert.equal(stageLabel("leads"), "Leads");
  assert.equal(stageLabel("potential"), "Potential Clients");
  assert.equal(stageLabel("active"), "Active Clients");
  assert.equal(nextClientStage("leads"), "potential");
  assert.equal(nextClientStage("potential"), "active");
  assert.equal(nextClientStage("active"), null);
});

test("parseCrmState safely ignores malformed and unknown stored rows", () => {
  assert.deepEqual(parseCrmState(null), EMPTY_CRM_STATE);
  assert.deepEqual(parseCrmState("not json"), EMPTY_CRM_STATE);
  assert.deepEqual(
    parseCrmState(
      JSON.stringify({
        clients: [
          { id: "c1", name: "Ada", stage: "leads", phone: "08012345678" },
          { id: "bad", name: "Unknown stage", stage: "archived" },
          { name: "Missing id", stage: "potential" },
        ],
        bookings: [
          {
            id: "b1",
            stage: "leads",
            clientName: "Ada",
            scheduledAt: "2026-12-24T10:00",
            status: "upcoming",
          },
          { id: "b2", stage: "leads", clientName: "Bad status", scheduledAt: "x", status: "late" },
        ],
      }),
    ),
    {
      clients: [
        {
          id: "c1",
          name: "Ada",
          phone: "08012345678",
          propertyInterest: "",
          stage: "leads",
          createdAt: "",
        },
      ],
      bookings: [
        {
          id: "b1",
          stage: "leads",
          clientId: null,
          clientName: "Ada",
          property: "",
          scheduledAt: "2026-12-24T10:00",
          status: "upcoming",
          notes: "",
          createdAt: "",
        },
      ],
    },
  );
});

test("clients can be added, moved between stages and removed with their bookings", () => {
  let state = addClient(
    EMPTY_CRM_STATE,
    { name: "  Ada Obi ", phone: " 0801 ", propertyInterest: "2-bed in Lekki", stage: "leads" },
    { id: "client-1", now: "2026-12-22T09:00:00.000Z" },
  );
  assert.equal(state.clients.length, 1);
  assert.equal(state.clients[0].name, "Ada Obi");
  assert.equal(state.clients[0].phone, "0801");

  state = addClient(state, { name: "   ", stage: "leads" }, { id: "ignored" });
  assert.equal(state.clients.length, 1);

  state = addBooking(
    state,
    {
      stage: "leads",
      clientId: "client-1",
      clientName: "Ada Obi",
      property: "Green Park",
      scheduledAt: "2026-12-24T10:00",
    },
    { id: "booking-1" },
  );
  state = moveClientStage(state, "client-1", "active");
  assert.equal(state.clients[0].stage, "active");
  assert.equal(state.bookings[0].stage, "active");

  state = removeClient(state, "client-1");
  assert.equal(state.clients.length, 0);
  assert.equal(state.bookings.length, 0);
});

test("inspection bookings validate required fields and update status or removal", () => {
  let state = addBooking(
    EMPTY_CRM_STATE,
    { stage: "potential", clientName: "  ", scheduledAt: "2026-12-24T10:00" },
    { id: "ignored" },
  );
  assert.equal(state.bookings.length, 0);

  state = addBooking(
    state,
    {
      stage: "potential",
      clientName: "Tunde",
      property: "Ikoyi flat",
      scheduledAt: "2026-12-24T10:00",
      notes: "Call on arrival",
    },
    { id: "booking-2" },
  );
  assert.equal(state.bookings[0].status, "upcoming");
  assert.equal(state.bookings[0].notes, "Call on arrival");

  state = updateBookingStatus(state, "booking-2", "completed");
  assert.equal(state.bookings[0].status, "completed");

  state = removeBooking(state, "booking-2");
  assert.equal(state.bookings.length, 0);
});

test("booking time formatting returns a safe fallback for empty or invalid input", () => {
  assert.equal(formatBookingTime(""), "No date set");
  assert.equal(formatBookingTime("not-a-date"), "not-a-date");
});
