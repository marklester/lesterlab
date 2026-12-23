# Plex collections

`christmas.json` records the desired membership of the Movies library's
Christmas collection, including requested movies that are still downloading.
Match movies by TMDB/IMDb GUID when rebuilding the collection; Plex rating
keys are specific to a server and are deliberately omitted.

The `plex-collections` CronJob checks imported movies every five minutes and
adds the desired Christmas/Winter memberships without removing existing tags.
It matches stable GUIDs and leaves missing files pending. Its script and
generated movie list live in `manifests/plex/plex-collections.configmap.yaml`.
Update that ConfigMap's `collections.json` together with the membership files;
`node --test config/plex/collections.test.mjs` verifies they agree.
The job reads Plex's existing credential from the config PVC mounted read-only;
no credential is embedded in the manifests. Radarr already notifies Plex on
import. After applying memberships, the job incrementally scans Tunarr's Movies
library, waits for completion, and syncs its collection metadata,
and the five-minute channel jobs pick up the updated catalog automatically.

`winter-movies.json` and `winter-tv.json` record the Winter collections.
Movies includes the Christmas collection plus Frozen, Johnny Tsunami, and
When Harry Met Sally. TV contains individual Christmas, winter, snow, skiing,
Hanukkah, and New Year episodes, rather than every episode of those shows.
The TV list is a configuration record, not automatically reconciled. Preserve
each item's other collection memberships when applying it.

Tunarr imports Plex collection membership as program tags during its media
sync. The Holidays channel includes Christmas-tagged movies and episodes.
Kids Holidays selects only G/PG movies from the same collection, alongside
its approved children's episodes; no separate Plex kids collection is needed.
The five-minute holiday jobs generate a deterministic seven-day manual lineup,
protecting 7 a.m.–9 p.m. Eastern from repeats when enough unique seasonal
content exists. Overnight repeats remain possible. Changes to a collection
enter the lineup after Tunarr syncs the metadata and the next channel job runs.

The existing Tunarr DVR also enables channel 16, Holiday Movies, mapped from
device channel `16` to XMLTV channel `C16.103.tunarr.com`. Preserve the other
channel mappings when adding it to a fresh Plex DVR, then refresh the guide.
