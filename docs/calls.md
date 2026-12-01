# Calls

Voice and video calls inside Northcroft, one to one or as a group, with notes.

## How a call works

1. The caller picks one or more people (Calls > New call, a person's card, or a chat's header).
   `call_start` makes the call and a row per person in `call_participants` ("ringing") and notifies them.
2. Someone answers (`call_answer`). Everyone on the call joins the Realtime channel `call:<id>` and
   swaps connection details. From then on the phones talk to each other directly, each to each
   (WebRTC): no sound or picture passes through the server.
3. People leave with `call_leave`. The call ends when nobody is left to talk to. A call the caller
   hangs up before anyone answers leaves "Missed call" for the people who were rung.

The app changes calls only through the database functions in `0063_group_calls_video_and_notes.sql`.
An older copy of the app that writes to `calls` directly is mirrored by the `calls_direct` trigger.

- Voice works for the whole team at once. Cameras work with up to 4 people on the call
  (each phone sends its picture to every other phone).
- `call_sweep` runs every minute: stops ringing after a minute, drops people whose app went away
  (no "still here" for 90 seconds), ends empty calls.

## Ringing

- App open: the call screen appears (Realtime, with a check every 20 seconds as a safety net).
- App closed: a notification "<name> / Voice call on Northcroft". It is sent again every 9 seconds
  while the call rings, and "Missed call" takes its place if it isn't answered.
- A full-screen ring with the app closed (like a phone call) needs the installed iPhone or Android
  app with its own call code (CallKit, a full-screen notification). Not built yet.

## The relay (TURN)

Two phones on mobile data often can't reach each other directly. A relay fixes that: Cloudflare
Realtime TURN, free up to 1,000 GB a month. Set two Edge Function secrets in Supabase:

    CLOUDFLARE_TURN_KEY_ID      the TURN key's ID
    CLOUDFLARE_TURN_API_TOKEN   the TURN key's API token

Without them calls still connect on most Wi-Fi networks. `call_log` shows for each call whether the
relay was available and which kind of route each connection found.

## Notes

- Typed notes: each person's own pad, saved on their `call_participants` row, shown to everyone
  who was on the call.
- Automatic notes ("Write up this call"): the phone of whoever turns it on records everyone's
  sound in pieces of four minutes, uploaded under `calls/<call id>/` in the private files bucket
  (only people on the call can reach it). Everyone sees and hears that notes are on; anyone can
  turn them off. The `call-notes` function writes each piece out with Groq Whisper, deletes the
  audio, and at the end writes the summary, decisions and action points (Claude; Groq's own model
  if there is no Claude key) to `call_notes`.

## When a call doesn't work

`call_log` has a line for each step on each phone: `start`, `mic`, `channel`, `ice`, `answer`,
`connected` (with the kind of route), `link_lost`, `lost`, `end`. Managers can read everyone's.

## Testing

`sqltest.mjs` runs the migration in a real Postgres (PGlite) and tests every call path.
`calltest.py` drives several signed-in browsers with fake microphones and cameras through real
calls: voice, cancel and decline, group, video, adding people, notes, opening the app while a call
rings, busy, and last week's app talking to the new one.
