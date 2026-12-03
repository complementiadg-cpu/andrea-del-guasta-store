import Stripe from "npm:stripe@14.21.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { finalizePaidSession, loadCheckoutSession, paymentDependencies } from "../_shared/payment-finalization.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const respond = (status: number, body: object) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  if (req.method !== "POST") return respond(405, { error: "Metodo non consentito." });
  let sessionId: string;
  try {
    const body = await req.json();
    if (typeof body?.sessionId !== "string" || !/^cs_(test|live)_[a-zA-Z0-9]+$/.test(body.sessionId)) {
      return respond(400, { error: "Sessione non valida." });
    }
    sessionId = body.sessionId;
  } catch {
    return respond(400, { error: "Richiesta non valida." });
  }
  try {
    const secretKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!secretKey) throw new Error("Configurazione pagamento mancante.");
    const stripe = new Stripe(secretKey.trim(), {
      apiVersion: "2023-10-16", httpClient: Stripe.createFetchHttpClient(),
    });
    const session = await loadCheckoutSession(stripe, sessionId);
    const result = await finalizePaidSession(session, { ...paymentDependencies(), deferNotificationErrors: true });
    return respond(200, result);
  } catch {
    console.error("confirm-checkout-session: verifica ordine non completata.");
    return respond(500, { error: "Impossibile confermare l'ordine al momento. Riprova tra poco." });
  }
});