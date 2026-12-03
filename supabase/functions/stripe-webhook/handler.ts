import Stripe from "npm:stripe@14.21.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { finalizePaidSession, loadCheckoutSession, paymentDependencies } from "../_shared/payment-finalization.ts";

interface WebhookDependencies {
  stripe: Stripe;
  signingSecret: string;
  loadSession?: typeof loadCheckoutSession;
  finalize?: (session: Stripe.Checkout.Session) => Promise<unknown>;
}

export function createWebhookHandler({ stripe, signingSecret, loadSession = loadCheckoutSession,
  finalize = (session) => finalizePaidSession(session, paymentDependencies()) }: WebhookDependencies) {
  const respond = (status: number, body: object) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return respond(405, { error: "Metodo non consentito." });
    const signature = req.headers.get("stripe-signature");
    if (!signature) return respond(400, { error: "Firma Stripe mancante." });
    // Signature verification must use the untouched raw request body.
    let event: Stripe.Event;
    try {
      const body = await req.text();
      if (body.length > 1_000_000) return respond(413, { error: "Richiesta troppo grande." });
      event = await stripe.webhooks.constructEventAsync(body, signature, signingSecret,
        undefined, Stripe.createSubtleCryptoProvider());
    } catch {
      return respond(400, { error: "Firma Stripe non valida." });
    }
    if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
      return respond(200, { received: true, ignored: true });
    }
    const checkout = event.data.object as Stripe.Checkout.Session;
    // Ignore sessions from other uses of this Stripe account, without order metadata.
    if (!checkout.metadata?.order_id) return respond(200, { received: true, ignored: true });
    if (typeof checkout.id !== "string" || !/^cs_(test|live)_[a-zA-Z0-9]+$/.test(checkout.id)) {
      return respond(400, { error: "Sessione non valida." });
    }
    try {
      await finalize(await loadSession(stripe, checkout.id));
      return respond(200, { received: true });
    } catch {
      console.error("stripe-webhook: conferma o notifiche da ritentare.");
      return respond(500, { error: "Conferma ordine da ritentare." });
    }
  };
}