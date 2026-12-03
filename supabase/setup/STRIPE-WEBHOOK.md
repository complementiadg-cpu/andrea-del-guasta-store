# Attivazione della conferma automatica Stripe

Il codice è pronto ma il progetto esterno deve essere aggiornato dal proprietario; salvare il codice in Lovable non pubblica le funzioni.

1. Esegui `supabase/setup/stripe-webhook.sql` nell'editor SQL del progetto esistente. Aggiunge due date di invio email, senza aprire l'accesso ai dati dei clienti.
2. Pubblica **stripe-webhook** e ripubblica **confirm-checkout-session** includendo la cartella **_shared**. Da una copia aggiornata del repository, con Supabase CLI autenticata:

```sh
supabase functions deploy stripe-webhook --project-ref hccocbtdculxepukbxrc --no-verify-jwt
supabase functions deploy confirm-checkout-session --project-ref hccocbtdculxepukbxrc --no-verify-jwt
```

`stripe-webhook` deve avere la verifica JWT disattivata: autentica Stripe tramite la firma del messaggio, non tramite una sessione utente. Non basta copiare solo `index.ts`: sono necessarie anche `handler.ts` e `_shared/payment-finalization.ts`.

3. In **Stripe → Workbench/Sviluppatori → Webhook**, crea una destinazione nella stessa modalità dell'attuale pagamento, con URL:

```text
https://hccocbtdculxepukbxrc.supabase.co/functions/v1/stripe-webhook
```

Seleziona gli eventi:
- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`

4. Copia il segreto di firma della destinazione e salvalo nei Secrets del progetto esterno come **STRIPE_WEBHOOK_SECRET**. Non inviarlo in chat. Mantieni **STRIPE_SECRET_KEY** e **RESEND_API_KEY** già configurati. Non è necessario cambiare il negozio né attivare un nuovo servizio.

5. Verifica con un ordine in modalità test, senza visitare `/grazie`: la consegna in Stripe deve dare HTTP 200, l'ordine deve diventare `paid` e devono arrivare le due email. Reinvia lo stesso evento: nessuna seconda email. Confronta totale e articoli con Stripe. Un evento fittizio di Stripe senza un vero ordine associato viene ignorato e non è un collaudo completo.

Non completare pagamenti reali per un collaudo automatico. In produzione le carte vengono realmente addebitate.

## Comportamento

- Firma verificata sul messaggio originale; richieste senza firma, alterate o scadute respinte.
- Importi, nomi e quantità riletti dalla sessione Stripe; categoria, misura e dati cliente mantenuti dall'ordine.
- Aggiornamento ordine condiviso con la pagina di conferma.
- Errori di salvataggio o invio email restituiscono HTTP 500 al webhook affinché Stripe ritenti.
- Le date separate per destinatario evitano reinvii; l'idempotenza Resend copre chiamate concorrenti e la finestra tra invio e salvataggio. Le chiavi Resend hanno una durata di 24 ore: un guasto continuato al salvataggio delle date oltre tale finestra richiede controllo manuale per evitare duplicati.
- Gli ordini precedenti senza date di notifica possono ricevere una conferma quando si reinvia manualmente un evento o si riapre la pagina di ringraziamento; non reinviare eventi storici in massa.

## Test locali

```sh
bun run test:payments
```

I test usano firme e dati fittizi e non chiamano Stripe, Resend né il database reale. L'attivazione esterna e la consegna reale delle email restano da verificare dopo la configurazione.