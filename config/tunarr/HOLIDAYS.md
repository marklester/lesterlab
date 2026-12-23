# Holiday channels

The `tunarr-holidays` ConfigMap in
`kubernetes/argocd/main-cluster/manifests/tunarr/` contains the seasonal channel
automation. Three five-minute CronJobs mount its entry point and `daytime.mjs`.

Channel 16, Holiday Movies, uses `movies.json` and accepts movies only. It uses
the Christmas, Halloween, and Summer Movies tags in their respective seasons,
and the full source movie library between those seasons. It shares the
7 a.m.–9 p.m. repeat protection and the Christmas season's 10% daily Winter
airtime cap. Whole films can leave more of that budget unused than episodes.
The two mixed channels keep their existing show and rating filters.

The scheduler reads the full current smart collections and generates seven
days of continuous manual programming, anchored to Eastern midnight. It
avoids repeating a movie or exact episode within 7 a.m.–9 p.m., including
programs that begin before 7 a.m. and overlap that window. Overnight repeats
do not consume daytime eligibility. Shows rotate when other shows are
available, and movies favor those least recently used in the daytime plan.
Holidays normally selects seven episodes per movie; Kids Holidays selects
three. If one pool runs out of unique daytime content, the other fills in.

During Christmas, Plex's Winter collection supplies up to 10% of each
Eastern calendar day's total airtime. Movies and episodes share one duration
budget, rather than having separate selection quotas. A normal 24-hour day
allows 144 Winter minutes; DST days use their actual 23/25-hour lengths.
Programs crossing midnight charge their actual overlap to each day.
Whole programs are retained, so an unfillable remainder stays Christmas and
the Winter share can finish slightly below 10%.

Movies and episodes already in the Christmas pools remain in the Christmas
portion, even if also tagged Winter. Winter episodes on Kids Holidays must
pass the same approved-show and TV-rating filters; Winter movies must be G/PG.
Daytime repeat protection remains in force. The script audits each day's
Winter airtime again after saving the live lineup.

The Christmas pools currently fill every daytime window without repeats.
Smaller seasonal pools can run out: the preview reports those repeats rather
than introducing blank time or unapproved content. The Christmas job refuses
to apply a plan with daytime duplicates. The children's show and rating
restrictions remain in force.

Runs are deterministic for the channel, date, and program catalog. A periodic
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
the kids channel, or to `movies.json` for Holiday Movies. Planning does not
change collections or channels, including when previewing a new channel.
