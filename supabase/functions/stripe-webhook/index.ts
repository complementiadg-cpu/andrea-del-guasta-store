import Stripe from "npm:stripe@14.21.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createWebhookHandler } from "./handler.ts";

const secretKey = Deno.env.get("STRIPE_SECRET_KEY");
const signingSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");

if (!secretKey || !signingSecret) {
  Deno.serve(() => new Response(JSON.stringify({ error: "Webhook non configurato." }), {
    status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
  }));
} else {
  const stripe = new Stripe(secretKey.trim(), {
    apiVersion: "2023-10-16", httpClient: Stripe.createFetchHttpClient(),
  });
  Deno.serve(createWebhookHandler({ stripe, signingSecret: signingSecret.trim() }));
}