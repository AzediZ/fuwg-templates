# FUWG Templates

A community library of Hearts of Iron IV **division**, **ship** and **plane** designs for FUWG. People design them right on the site, the same way as in game, and publish without an account.

**Site:** https://azediz.github.io/fuwg-templates/

## Adding a template

1. Press **Design a template** and pick Division, Ship or Plane.
2. Build it:
   - **Division:** click a slot to add a battalion, support company or regimental support company. The same rules as in game apply (one unit group per regiment, regimental support needs 3 battalions, no duplicate support companies, Army HQ templates). Tank battalions use tanks you design in the **Tank designs** section underneath.
   - **Ship / plane:** pick a hull or airframe, then click each slot to choose a module. Only modules that fit are offered.
   - Stats update as you go. They are base values, before technologies and doctrines.
3. Add your name, and optionally notes, a doctrine and up to 3 screenshots. Press **Publish template**.

The browser that published a template keeps a private edit link, so you can change or delete it later from the template's page. The link is also shown once after publishing, for using another device.

## Setting up publishing (one time)

Publishing goes through a small free Cloudflare Worker (`worker/submit-worker.js`). It holds a GitHub token, so visitors never need one, and saves each template as a commit to this repository. The Pages workflow then republishes the site.

1. **GitHub token.** Go to https://github.com/settings/personal-access-tokens/new and create a fine-grained token:
   - Resource owner: AzediZ. Repository access: **Only select repositories** → `fuwg-templates`.
   - Repository permissions: **Contents → Read and write**. Nothing else.
   - Copy the token.
2. **Worker.** In the Cloudflare dashboard open **Workers & Pages**, choose **Create**, and start from the Hello World worker. Name it `fuwg-templates` and deploy it. Then press **Edit code**, replace everything with the contents of `worker/submit-worker.js`, and deploy again.
3. **Settings.** In the worker's **Settings → Variables and secrets**, add:

   | Name | Type | Value |
   | --- | --- | --- |
   | `GITHUB_TOKEN` | Secret | the token from step 1 |
   | `ADMIN_KEY` | Secret | any long random text, for moderating (see below) |
   | `REPO` | Text | `AzediZ/fuwg-templates` |
   | `BRANCH` | Text | `main` |
   | `ALLOWED_ORIGIN` | Text | `https://azediz.github.io` |

4. Open the worker's `https://fuwg-templates.<your-subdomain>.workers.dev` address. It should say `"ok":true`.
5. Put that address in `assets/config.js` as `submitUrl`.

Optional bot check: create a Cloudflare Turnstile widget for `azediz.github.io`, add its secret to the worker as `TURNSTILE_SECRET`, and put its site key in `assets/config.js` as `turnstileSiteKey`.

## Moderation

Open `https://azediz.github.io/fuwg-templates/#admin/<your ADMIN_KEY>` once. That browser then shows **Edit** on every template, and the edit page has **Delete**. You can also delete a file from `data/entries/` on GitHub.

## Updating the game data

The designers read `data/game.json`, built from the game and the FUWG mod files. After a FUWG or game update, run this on a PC that has both, then commit the new `data/game.json`:

```sh
python tools/extract_game_data.py \
  --game "G:/SteamLibrary/steamapps/common/Hearts of Iron IV" \
  --mod "G:/SteamLibrary/steamapps/workshop/content/394360/3000971521" \
  --out data/game.json
```

It needs only Python 3, no extra packages. Mod files replace game files with the same path, the same way the game loads them.

## How it fits together

- `index.html`, `assets/`: the site. Plain HTML, CSS and JavaScript with no build step. `assets/engine.js` has the game rules and stat formulas, `assets/designers.js` draws the designers, `assets/app.js` runs the pages and the form.
- `data/entries/<type>/<id>.json`: one file per template, written by the worker. `editKeyHash` is a hash of the edit link's key, never the key itself.
- `.github/workflows/pages.yml`: builds `data/templates.json` from the entries (`scripts/build-index.mjs`) and deploys the site on every push to `main`.

## Previewing locally

```sh
node scripts/build-index.mjs
python3 -m http.server 8000
```

Then open http://localhost:8000.
