# Cloud save (Supabase)

The Claude version and the Home Screen app share one saved game through a free Supabase project
(`become-it`, ref `odwrqeicstecktezdfpt`). Newest `updated` wins. The database setup is in `supabase/setup.sql`.

- Table `game_state` (one row, `main`) holds the game. `game_state_history` keeps the last 30 saves.
- Tables are closed to the public key. Only `bi_get(code)` and `bi_put(code, data, updated)` can be called,
  and only with the sync code stored in `sync_secret`. The publishable key in the app is public by design.
- Claude version: talks to Supabase through the Supabase connector (`execute_sql`) and can show the phone code
  (Locker > Hero, sound, backup and sync > Show phone code).
- Home Screen app: paste that code once in the same place and tap Connect. It syncs on open, when back online,
  and 2 seconds after each change.
