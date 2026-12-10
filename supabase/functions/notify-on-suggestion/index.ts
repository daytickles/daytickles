// supabase/functions/notify-on-suggestion/index.ts
//
// Fired by a Database Webhook on `idea_suggestions` INSERT (migration
// 0093). Sends one Expo push to the team's own account (the
// NOTIFY_USER_ID function secret), so a new Sense or Nudge suggestion is
// noticed. Same pattern as notify-on-like: deploy by pasting into the
// dashboard's Edge Functions editor, with "Verify JWT" OFF; the webhook's
// Authorization header must be "Bearer <SUGGESTION_WEBHOOK_SECRET>".
// Setup steps: idea_suggestions_setup.md.
//
// Best-effort: the suggestion is already saved whatever happens here.
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const SENSE_NAMES: Record<string, string> = {
  see: 'See', hear: 'Hear', smell: 'Smell', taste: 'Taste', touch: 'Touch',
};

Deno.serve(async (req) => {
  const expectedSecret = Deno.env.get('SUGGESTION_WEBHOOK_SECRET');
  const authHeader = req.headers.get('Authorization');
  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  if (payload?.type !== 'INSERT' || payload?.table !== 'idea_suggestions') {
    return new Response('OK', { status: 200 });
  }

  const row = payload.record;
  const text = typeof row?.idea_text === 'string' ? row.idea_text.trim() : '';
  if (!text) return new Response('Bad Request', { status: 400 });

  const notifyUserId = Deno.env.get('NOTIFY_USER_ID');
  if (!notifyUserId) return new Response('OK', { status: 200 });

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );
  const { data: me } = await supabase
    .from('profiles')
    .select('expo_push_token')
    .eq('id', notifyUserId)
    .single();
  if (!me?.expo_push_token) return new Response('OK', { status: 200 });

  const QUEST_NAMES: Record<string, string> = {
    notice: 'Notice', explore: 'Explore', connect: 'Connect', create: 'Create', play: 'Play',
  };
  let what = 'New Nudge idea';
  if (row.kind === 'sense') what = `New Sense idea (${SENSE_NAMES[row.sense] || 'Sense'})`;
  else if (row.kind === 'quest') {
    what = row.quest_kind && QUEST_NAMES[row.quest_kind]
      ? `New Quick Quest idea (${QUEST_NAMES[row.quest_kind]})`
      : 'New Quick Quest idea';
  }

  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        to: me.expo_push_token,
        sound: 'default',
        title: 'DayTickles: idea suggested',
        body: `${what}: "${text}"`,
        // Must match ANDROID_CHANNEL_ID in lib/reminders.js.
        channelId: 'default',
      }),
    });
    console.log('Expo push response:', res.status, await res.text());
  } catch (err) {
    console.error('Expo push send failed:', err);
  }
  return new Response('OK', { status: 200 });
});
