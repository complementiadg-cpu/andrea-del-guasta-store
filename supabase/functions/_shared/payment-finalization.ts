import type Stripe from "npm:stripe@14.21.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const OWNER_EMAIL = "info@andreadelguasta.com";
const FROM = "Andrea Del Guasta <info@andreadelguasta.com>";
const euro = (n: number) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(n);
const escapeHtml = (value: unknown): string => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
// Only apply escaping to display data, never to email recipients or database writes.
const escapeFields = (value: any): any => Array.isArray(value) ? value.map(escapeFields)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, escapeFields(entry)]))
  : typeof value === "string" ? escapeHtml(value) : value;

export interface PaymentDependencies {
  db: SupabaseClient;
  sendEmail: (to: string, subject: string, html: string, idempotencyKey: string) => Promise<void>;
  deferNotificationErrors?: boolean;
}

export function paymentDependencies(): PaymentDependencies {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Configurazione ordini mancante.");
  return {
    db: createClient(url, key),
    async sendEmail(to, subject, html, idempotencyKey) {
      const apiKey = Deno.env.get("RESEND_API_KEY");
      if (!apiKey) throw new Error("RESEND_API_KEY non configurata.");
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ from: FROM, to: [to], subject, html }),
      });
      if (!response.ok) throw new Error(`Invio email fallito (${response.status}).`);
      // Provider responses and customer details must not enter logs.
    },
  };
}

export async function loadCheckoutSession(stripe: Stripe, sessionId: string): Promise<Stripe.Checkout.Session> {
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const items = await stripe.checkout.sessions.listLineItems(sessionId, {
    limit: 100, expand: ["data.price.product"],
  }).autoPagingToArray({ limit: 1000 });
  session.line_items = { object: "list", data: items, has_more: false, url: "" };
  return session;
}

export async function finalizePaidSession(session: Stripe.Checkout.Session, dependencies: PaymentDependencies) {
  const paid = session.payment_status === "paid";
  const orderId = session.metadata?.order_id || null;
  const customerEmail = session.customer_details?.email ?? session.customer_email ?? null;
  const amountTotal = (session.amount_total ?? 0) / 100;
  const lineItems = (session.line_items?.data ?? []).map((li) => ({
    name: li.description, quantity: li.quantity ?? 1, amount: (li.amount_total ?? 0) / 100,
  }));
  const result = { paid, status: session.payment_status, email: customerEmail, amountTotal,
    currency: session.currency ?? "eur", orderId, items: lineItems };
  if (!paid) return result;
  if (!orderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    throw new Error("Pagamento non associato a un ordine valido.");
  }
  const { db, sendEmail } = dependencies;
  const { data: existing, error: readError } = await db.from("Ordini").select("*").eq("id", orderId).maybeSingle();
  if (readError || !existing) throw new Error("Ordine non disponibile.");
  if (existing.stripe_session_id && existing.stripe_session_id !== session.id) {
    throw new Error("Sessione non corrispondente all'ordine.");
  }
  // Financial amounts and ordered quantities come from Stripe, not the browser.
  const remainingArticles = [...(existing.articoli ?? [])];
  const articles = (session.line_items?.data ?? []).map((li) => {
    const product = li.price?.product;
    const sku = product && typeof product !== "string" && !product.deleted ? product.metadata?.sku : null;
    // Consume each matching row once: one SKU can have multiple custom sizes.
    const index = remainingArticles.findIndex((item: any) => sku && item.sku === sku);
    const original = index >= 0 ? remainingArticles.splice(index, 1)[0] : {};
    return { ...original, sku: sku || original.sku, nome: li.description, quantita: li.quantity ?? 1,
      prezzo: (li.price?.unit_amount ?? Math.round((li.amount_subtotal ?? 0) / (li.quantity || 1))) / 100 };
  });
  const canonical = { stato: "paid", stripe_session_id: session.id, totale: amountTotal,
    subtotale: (session.amount_subtotal ?? 0) / 100,
    costo_spedizione: (session.total_details?.amount_shipping ?? 0) / 100, articoli: articles };
  const { data: updated, error: updateError } = await db.from("Ordini").update(canonical).eq("id", orderId)
    .or(`stripe_session_id.is.null,stripe_session_id.eq.${session.id}`).select("id").maybeSingle();
  if (updateError || !updated) throw new Error("Conferma ordine non salvata.");
  const orderData = { ...existing, ...canonical };
  // Dettagli reali dell'ordine dal record Supabase
  const safeOrder = escapeFields(orderData);
  const shipping = (safeOrder?.indirizzo_spedizione || {}) as Record<string, string>;
  const billing = (safeOrder?.indirizzo_fatturazione || null) as Record<string, string> | null;
  const nomeCliente = [safeOrder?.nome, safeOrder?.cognome].filter(Boolean).join(" ") || "N/D";
  const telefonoCliente = safeOrder?.telefono || "N/D";
  const emailCliente = safeOrder?.email || escapeHtml(customerEmail) || "N/D";
  const metodoSpedizione = safeOrder?.metodo_spedizione || null;
  const costoSpedizione = typeof safeOrder?.costo_spedizione === "number" ? orderData.costo_spedizione : null;
  const subtotale = typeof safeOrder?.subtotale === "number" ? orderData.subtotale : null;
  const codiceSconto = safeOrder?.codice_sconto || null;
  
  // Articoli con tutti i dettagli (SKU, categoria, misura personalizzata)
  type Articolo = {
    nome?: string;
    sku?: string;
    categoria?: string;
    prezzo?: number;
    quantita?: number;
    misura_personalizzata?: string | null;
  };
  const articoli: Articolo[] =
    Array.isArray(safeOrder?.articoli) && safeOrder.articoli.length > 0
      ? safeOrder.articoli
      : lineItems.map((i) => ({ nome: escapeHtml(i.name), quantita: i.quantity, prezzo: i.amount / (i.quantity || 1) }));
  
  const formatMisura = (m?: string | null) => {
    if (!m) return "";
    const label = /^\d+([.,]\d+)?$/.test(String(m).trim()) ? `${String(m).trim()} cm` : m;
    return `<div style="font-size:12px;color:#666;margin-top:2px">Misura personalizzata: ${label}</div>`;
  };
  
  const rows = articoli
    .map((a) => {
      const titolo = a.nome || "Articolo";
      const meta = [a.sku ? `SKU: ${a.sku}` : "", a.categoria || ""].filter(Boolean).join(" · ");
      const qty = a.quantita ?? 1;
      const prezzo = typeof a.prezzo === "number" ? euro(a.prezzo) : "—";
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #eee">
          <div style="font-weight:bold">${titolo}</div>
          ${meta ? `<div style="font-size:12px;color:#666;margin-top:2px">${meta}</div>` : ""}
          ${formatMisura(a.misura_personalizzata)}
        </td>
        <td style="padding:8px 0;text-align:right;border-bottom:1px solid #eee;vertical-align:top">× ${qty}<br/>${prezzo}</td>
      </tr>`;
    })
    .join("");
  
  const summary = `
    <table style="width:100%;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;font-size:14px;margin-top:10px">
      ${rows}
      ${subtotale !== null ? `<tr><td style="padding:6px 0">Subtotale</td><td style="padding:6px 0;text-align:right">${euro(subtotale)}</td></tr>` : ""}
      ${metodoSpedizione ? `<tr><td style="padding:6px 0">Spedizione — ${metodoSpedizione}</td><td style="padding:6px 0;text-align:right">${costoSpedizione !== null ? euro(costoSpedizione) : "—"}</td></tr>` : ""}
      ${codiceSconto ? `<tr><td style="padding:6px 0">Codice sconto</td><td style="padding:6px 0;text-align:right">${codiceSconto}</td></tr>` : ""}
      <tr>
        <td style="padding:10px 0;font-weight:bold">Totale</td>
        <td style="padding:10px 0;text-align:right;font-weight:bold;font-size:16px">${euro(amountTotal)}</td>
      </tr>
    </table>`;
  
  const addressBlock = (a: Record<string, string>) => `
    <p style="margin:3px 0">${a.address || "N/D"}</p>
    <p style="margin:3px 0">${a.postalCode || ""} ${a.city || ""} ${a.country ? `(${a.country})` : ""}</p>`;
  
  // Modello HTML completo destinato all'Owner del sito
  const ownerHtml = `
    <div style="font-family:Helvetica,Arial,sans-serif;color:#333;max-width:600px;line-height:1.5">
      <h2 style="border-bottom:2px solid #222;padding-bottom:8px;margin-top:0">Nuovo ordine pagato</h2>
  
      <p style="margin:4px 0"><strong>Ordine:</strong> ${orderId ? `#${orderId}` : "n.d."}</p>
      <p style="margin:4px 0"><strong>Sessione Stripe:</strong> <code style="background:#f4f4f4;padding:2px 4px">${session.id}</code></p>
  
      <hr style="border:0;border-top:1px solid #ddd;margin:15px 0" />
  
      <h3 style="margin-bottom:8px;color:#111">Dati Cliente</h3>
      <p style="margin:3px 0"><strong>Nome e Cognome:</strong> ${nomeCliente}</p>
      <p style="margin:3px 0"><strong>Email:</strong> ${emailCliente}</p>
      <p style="margin:3px 0"><strong>Telefono:</strong> ${telefonoCliente}</p>
  
      <hr style="border:0;border-top:1px solid #ddd;margin:15px 0" />
  
      <h3 style="margin-bottom:8px;color:#111">Indirizzo di Spedizione</h3>
      ${addressBlock(shipping)}
  
      ${
        billing && Object.keys(billing).length > 0
          ? `<hr style="border:0;border-top:1px solid #ddd;margin:15px 0" />
             <h3 style="margin-bottom:8px;color:#111">Indirizzo di Fatturazione</h3>
             ${addressBlock(billing)}`
          : ""
      }
  
      <hr style="border:0;border-top:1px solid #ddd;margin:15px 0" />
  
      <h3 style="margin-bottom:8px;color:#111">Riepilogo Articoli</h3>
      ${summary}
    </div>`;

  // Separate durable delivery markers + provider idempotency handle refreshes,
  // concurrent webhook/browser calls, and retries after a partial email failure.
  const failures: string[] = [];
  async function notify(kind: "owner" | "customer", to: string, subject: string, html: string) {
    const column = kind === "owner" ? "owner_notified_at" : "customer_notified_at";
    if (existing[column]) return;
    try {
      await sendEmail(to, subject, html, `order-${session.id}-${kind}`);
      const { error } = await db.from("Ordini").update({ [column]: new Date().toISOString() }).eq("id", orderId);
      if (error) throw new Error("Esito notifica non salvato.");
    } catch {
      failures.push(kind);
    }
  }
  await notify("owner", OWNER_EMAIL, `Nuovo ordine pagato #${orderId} — ${euro(amountTotal)}`, ownerHtml);
  if (customerEmail) {
    await notify("customer", customerEmail, "Conferma del tuo ordine — ANDREADELGUASTA",
      `<p style="font-family:Helvetica,Arial,sans-serif">Grazie per il tuo ordine.</p>${summary}
      <p style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#666">Ti scriveremo appena il tuo ordine sarà spedito. Per qualsiasi domanda: ${OWNER_EMAIL}</p>`);
  }
  if (failures.length && !dependencies.deferNotificationErrors) throw new Error("Notifiche ordine da ritentare: " + failures.join(", "));
  return result;
}
