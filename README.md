# Yule Log 🕯️

A cozy personal GitHub hearth, built for [Fly.io Hack-mas 2026](https://fly.io/hackmas).

## Hack-mas submission

- **Live demo:** https://hackmas-helper-yule-cal6q.sprites.app
- **Ugly Sweater Mode:** https://hackmas-helper-yule-cal6q.sprites.app/?ugly=1
- **Sprite:** `hackmas-helper-yule` (Fly.io, public URL)
- **Connector:** GitHub Sprites connector (`read:org,repo`, read-only)
- **Bluesky:** https://bsky.app/profile/yulelog-hackmas.snrd.social/post/3n5rqrwcl3227
- **Ugly Sweater post:** https://bsky.app/profile/yulelog-hackmas.snrd.social/post/3n5rt5lzmuk27

Yule Log runs on a Fly.io Sprite and reads your GitHub activity through the **GitHub Sprites connector**. It turns repositories, open PRs, open issues and recent public events into a festive dashboard:

- **The Naughty-or-Nice list** — every repository gets a Nice-o-meter and a verdict (`Nice`, `Nice-ish`, `Needs cocoa`, `Coal watch`).
- **The Night Before Shipmas** — a timeline of recent public GitHub activity.
- **Ask the Hearth** — three quick questions answered from your live data: what needs attention, what you shipped, and whether you deserve a cocoa break.
- **A persistent cocoa counter** — the "Take a cocoa break" button writes a small JSON counter to the Sprite's disk, so the total survives sleeps and restarts.
- **A daily Hearth Journal** — a Sprite automation runs `journal.mjs` every day at 06:00 UTC, even while the Sprite is asleep, and appends a small GitHub snapshot to `/home/sprite/yule-journal.jsonl`. The dashboard shows the latest entries.

No GitHub token is stored in the Sprite. The connector holds the credential; the app only calls the Sprite gateway.

## Run locally

```sh
node server.mjs
```

Then open `http://localhost:8080`. When run outside a Sprite, set `GITHUB_CONNECTOR` to a compatible gateway or mock.

## Deploy on a Sprite

```sh
fly sprites create hackmas-helper-yule --skip-console
fly sprites file push -r . hackmas-helper-yule:/home/sprite/yule-log
fly sprites exec -s hackmas-helper-yule -- bash -lc 'cd /home/sprite && nohup node /home/sprite/yule-log/server.mjs > /home/sprite/yule.log 2>&1 &'
fly sprites config update hackmas-helper-yule --url-auth public
fly sprites automations create daily-journal -s hackmas-helper-yule --cron '0 6 * * *' --exec -- node /home/sprite/yule-log/journal.mjs
```

The app listens on `0.0.0.0:8080`, the Sprite's default HTTP service port.
The Sprite name must start with `hackmas-helper` so the organization's GitHub connector policy lets it use the connector.

## Stack

- Node.js 22+ built-ins only (`http`, `fetch`, `fs`), no dependencies.
- Static single-page UI in `public/` (HTML/CSS/JS).
- GitHub connector: read-only `read:org,repo` through the Sprite gateway.

## License

MIT
