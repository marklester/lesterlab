# Holiday channels

The `tunarr-holidays` ConfigMap in
`kubernetes/argocd/main-cluster/manifests/tunarr/` contains the seasonal channel
automation. Both hourly CronJobs mount its entry point and `daytime.mjs`.

The scheduler reads the full current smart collections and generates seven
days of continuous manual programming, anchored to Eastern midnight. It
avoids repeating a movie or exact episode within 7 a.m.–9 p.m., including
programs that begin before 7 a.m. and overlap that window. Overnight repeats
do not consume daytime eligibility. Shows rotate when other shows are
available, and movies favor those least recently used in the daytime plan.
Holidays normally selects seven episodes per movie; Kids Holidays selects
three. If one pool runs out of unique daytime content, the other fills in.

The Christmas pools currently fill every daytime window without repeats.
Smaller seasonal pools can run out: the preview reports those repeats rather
than introducing blank time or unapproved content. The Christmas job refuses
to apply a plan with daytime duplicates. The children's show and rating
restrictions remain in force.

Runs are deterministic for the channel, date, and program catalog. An hourly
run leaves an identical saved lineup untouched; a new date or changed catalog
regenerates it. Before converting a channel, the script uses Tunarr's schedule
DELETE endpoint to remove the old random schedule and disable automatic cycle
rebuilds. It then saves and reads back the manual lineup and audits repeats.

Run the scheduler tests with:

```sh
node --test config/tunarr/holiday-scheduler.test.mjs
```

For a live preview, extract `holidays.mjs`, `daytime.mjs`, and `kids.json` from
the ConfigMap into the same directory. Run the entry point with `--plan` and
`TUNARR_URL=http://tunarr.home`; set `HOLIDAYS_CONFIG` to that `kids.json` for
the kids channel. Planning does not change collections or existing channels.
