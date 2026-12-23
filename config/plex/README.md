# Plex collections

`christmas.json` records the desired membership of the Movies library's
Christmas collection, matching Plex after the December 23, 2026 update.
Match movies by TMDB/IMDb GUID when rebuilding the collection; Plex rating
keys are specific to a server and are deliberately omitted.

This file is a configuration record, not an automatically applied manifest.
To reproduce the collection, add each listed movie to `Christmas` in Plex.
Keep the file in sync when changing collection membership.

`winter-movies.json` and `winter-tv.json` record the Winter collections.
Movies includes the Christmas collection plus Frozen, Johnny Tsunami, and
When Harry Met Sally. TV contains individual Christmas, winter, snow, skiing,
Hanukkah, and New Year episodes, rather than every episode of those shows.
Preserve each item's other collection memberships when applying these lists.

Tunarr imports Plex collection membership as program tags during its media
sync. The Holidays channel includes Christmas-tagged movies and episodes.
Kids Holidays selects only G/PG movies from the same collection, alongside
its approved children's episodes; no separate Plex kids collection is needed.
The hourly holiday jobs generate a deterministic seven-day manual lineup,
protecting 7 a.m.–9 p.m. Eastern from repeats when enough unique seasonal
content exists. Overnight repeats remain possible. Changes to a collection
enter the lineup after Tunarr syncs the metadata and the next hourly job runs.
