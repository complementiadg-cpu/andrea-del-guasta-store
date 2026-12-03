import { strict as assert } from "node:assert";
import { createHmac } from "node:crypto";
import Stripe from "npm:stripe@14.21.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { finalizePaidSession } from "../_shared/payment-finalization.ts";
import { createWebhookHandler } from "./handler.ts";

const orderId = "11111111-2222-4333-8444-555555555555";
const signingSecret = "local-test-fixture-not-a-provider-secret";
const stripe = new Stripe("local-test-fixture-not-an-api-key", {
  apiVersion: "2023-10-16", httpClient: Stripe.createFetchHttpClient(),
});
function session(paid = true): Stripe.Checkout.Session {
  return {
    id: "cs_test_fixture", payment_status: paid ? "paid" : "unpaid", currency: "eur",
    metadata: { order_id: orderId }, customer_details: { email: "buyer@example.com" },
    amount_total: 6000, amount_subtotal: 6000, total_details: { amount_shipping: 0 },
    line_items: { data: [{ description: "Bracciale in maglia argento", quantity: 1,
      amount_total: 6000, amount_subtotal: 6000,
      price: { unit_amount: 6000, product: { id: "prod_fixture", metadata: { sku: "BR262" } } },
    }] },
  } as unknown as Stripe.Checkout.Session;
}

function fixture() {
  const row: Record<string, any> = { id: orderId, stato: "pending", totale: 1, subtotale: 1,
    nome: "Cliente", cognome: "Prova", email: "buyer@example.com", telefono: "123456789",
    indirizzo_spedizione: { address: "Via Prova", city: "Signa", country: "Italia", postalCode: "50058" },
    articoli: [{ sku: "BR262", prezzo: 1, quantita: 1, categoria: "Bracciale", misura_personalizzata: "38" }],
    owner_notified_at: null, customer_notified_at: null, stripe_session_id: null };
  const sent: string[] = [];
  const providerKeys = new Set<string>();
  const controls = { failWrite: false, failCustomer: false, failMarker: false };
  const db = {
    from() {
      let values: Record<string, unknown> | null = null;
      const apply = () => {
        if (values && (controls.failWrite || controls.failMarker && "owner_notified_at" in values)) {
          return { data: null, error: { message: "simulated write failure" } };
        }
        if (values) Object.assign(row, values);
        return { data: structuredClone(row), error: null };
      };
      const builder = {
        select() { return builder; }, eq() { return builder; }, or() { return builder; },
        update(input: Record<string, unknown>) { values = input; return builder; },
        async maybeSingle() { return apply(); },
        then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
          return Promise.resolve(apply()).then(resolve, reject);
        },
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  const dependencies = { db, async sendEmail(to: string, _subject: string, _html: string, key: string) {
    if (controls.failCustomer && to === "buyer@example.com") throw new Error("simulated delivery failure");
    if (!providerKeys.has(key)) { providerKeys.add(key); sent.push(to); }
  } };
  return { row, sent, controls, dependencies };
}

function signedRequest(eventType = "checkout.session.completed", timestamp = Math.floor(Date.now() / 1000), tamper = false) {
  const body = JSON.stringify({ id: "evt_fixture", object: "event", type: eventType, data: { object: session() } });
  const digest = createHmac("sha256", signingSecret).update(`${timestamp}.${body}`).digest("hex");
  return new Request("http://localhost/webhook", { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${digest}` },
    body: tamper ? body.replace('"amount_total":6000', '"amount_total":100') : body });
}

Deno.test("unsigned requests cannot read or finalize an order", async () => {
  let calls = 0;
  const handler = createWebhookHandler({ stripe, signingSecret, loadSession: async () => { calls++; return session(); } });
  const response = await handler(new Request("http://localhost/webhook", { method: "POST", body: "{}" }));
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

Deno.test("tampered Stripe bodies cannot finalize an order", async () => {
  let calls = 0;
  const handler = createWebhookHandler({ stripe, signingSecret, loadSession: async () => { calls++; return session(); } });
  assert.equal((await handler(signedRequest(undefined, undefined, true))).status, 400);
  assert.equal(calls, 0);
});

Deno.test("expired Stripe signatures are rejected", async () => {
  const handler = createWebhookHandler({ stripe, signingSecret, finalize: async () => { throw new Error("must not run"); } });
  assert.equal((await handler(signedRequest(undefined, Math.floor(Date.now() / 1000) - 600))).status, 400);
});

Deno.test("signed webhook marks an order paid without visiting the thank-you page", async () => {
  const f = fixture();
  const handler = createWebhookHandler({ stripe, signingSecret, loadSession: async () => session(),
    finalize: (value) => finalizePaidSession(value, f.dependencies) });
  assert.equal((await handler(signedRequest())).status, 200);
  assert.equal(f.row.stato, "paid");
  assert.equal(f.row.stripe_session_id, "cs_test_fixture");
  assert.deepEqual(f.sent, ["info@andreadelguasta.com", "buyer@example.com"]);
});

Deno.test("unpaid completion waits for asynchronous payment success", async () => {
  const f = fixture();
  let loaded = session(false);
  const handler = createWebhookHandler({ stripe, signingSecret, loadSession: async () => loaded,
    finalize: (value) => finalizePaidSession(value, f.dependencies) });
  assert.equal((await handler(signedRequest())).status, 200);
  assert.equal(f.row.stato, "pending");
  assert.equal(f.sent.length, 0);
  loaded = session(true);
  assert.equal((await handler(signedRequest("checkout.session.async_payment_succeeded"))).status, 200);
  assert.equal(f.row.stato, "paid");
});

Deno.test("order prices are persisted from Stripe, not the submitted 1 euro", async () => {
  const f = fixture();
  await finalizePaidSession(session(), f.dependencies);
  assert.equal(f.row.totale, 60);
  assert.equal(f.row.subtotale, 60);
  assert.equal(f.row.costo_spedizione, 0);
  assert.equal(f.row.articoli[0].prezzo, 60);
  assert.equal(f.row.articoli[0].misura_personalizzata, "38");
});

Deno.test("browser refresh and duplicate webhook do not repeat delivered notifications", async () => {
  const f = fixture();
  await finalizePaidSession(session(), f.dependencies);
  await finalizePaidSession(session(), f.dependencies);
  assert.equal(f.sent.length, 2);
});

Deno.test("two custom sizes of the same SKU remain distinct in the paid order", async () => {
  const f = fixture();
  f.row.articoli.push({ ...f.row.articoli[0], misura_personalizzata: "40" });
  const value = session();
  const line = value.line_items?.data[0];
  assert.ok(line);
  if (value.line_items) value.line_items.data.push(structuredClone(line));
  value.amount_total = 12000;
  value.amount_subtotal = 12000;
  await finalizePaidSession(value, f.dependencies);
  assert.deepEqual(f.row.articoli.map((item: any) => item.misura_personalizzata), ["38", "40"]);
  assert.equal(f.row.totale, 120);
});

Deno.test("a write failure returns 500 so Stripe retries without sending notifications", async () => {
  const f = fixture();
  f.controls.failWrite = true;
  const handler = createWebhookHandler({ stripe, signingSecret, loadSession: async () => session(),
    finalize: (value) => finalizePaidSession(value, f.dependencies) });
  assert.equal((await handler(signedRequest())).status, 500);
  assert.equal(f.row.stato, "pending");
  assert.equal(f.sent.length, 0);
  f.controls.failWrite = false;
  assert.equal((await handler(signedRequest())).status, 200);
  assert.equal(f.row.stato, "paid");
});

Deno.test("a partial email failure retries only the undelivered recipient", async () => {
  const f = fixture();
  f.controls.failCustomer = true;
  await assert.rejects(() => finalizePaidSession(session(), f.dependencies));
  assert.equal(f.row.stato, "paid");
  assert.equal(f.sent.length, 1);
  f.controls.failCustomer = false;
  await finalizePaidSession(session(), f.dependencies);
  assert.deepEqual(f.sent, ["info@andreadelguasta.com", "buyer@example.com"]);
});

Deno.test("a delivery-marker write failure reuses the same provider idempotency key", async () => {
  const f = fixture();
  f.controls.failMarker = true;
  await assert.rejects(() => finalizePaidSession(session(), f.dependencies));
  f.controls.failMarker = false;
  await finalizePaidSession(session(), f.dependencies);
  assert.equal(f.sent.length, 2);
  assert.ok(f.row.owner_notified_at);
});

Deno.test("a session cannot replace a different payment linked to the order", async () => {
  const f = fixture();
  f.row.stripe_session_id = "cs_test_other";
  await assert.rejects(() => finalizePaidSession(session(), f.dependencies));
  assert.equal(f.row.stato, "pending");
  assert.equal(f.sent.length, 0);
});

Deno.test("browser confirmation still shows paid when email delivery is deferred to webhook retries", async () => {
  const f = fixture();
  f.controls.failCustomer = true;
  const result = await finalizePaidSession(session(), { ...f.dependencies, deferNotificationErrors: true });
  assert.equal(result.paid, true);
  assert.equal(result.amountTotal, 60);
  assert.equal(f.row.customer_notified_at, null);
});