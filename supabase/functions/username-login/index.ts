// Accesso del personale con nome utente (es. "lorisc") invece dell'email.
// Cerca l'email lato server e fa il login: chi prova un nome utente non vede mai l'email,
// e la risposta è la stessa sia se il nome utente non esiste sia se la password è sbagliata.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const WRONG = 'Nome utente o password non corretti.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Metodo non consentito.' }, 405);
  let username = '', password = '';
  try {
    const b = await req.json();
    username = String(b.username ?? '').trim().toLowerCase();
    password = String(b.password ?? '');
  } catch { return reply({ error: 'Richiesta non valida.' }, 400); }
  if (!/^[a-z0-9._-]{3,32}$/.test(username) || !password) return reply({ error: WRONG }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data } = await admin.from('staff').select('email, active').eq('username', username).maybeSingle();
  if (!data?.email || !data.active) return reply({ error: WRONG }, 400);

  const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { data: s, error } = await anon.auth.signInWithPassword({ email: data.email, password });
  if (error || !s.session) return reply({ error: WRONG }, 400);
  return reply({ access_token: s.session.access_token, refresh_token: s.session.refresh_token });
});
