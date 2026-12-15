# FUWG Templates

A community library of Hearts of Iron IV **army**, **ship** and **plane** templates for FUWG, with optional doctrines on every entry.

**Site:** https://azediz.github.io/FUWG-Templates/

## Adding a template

1. Open the site and press **Submit a template**, or go straight to a form:
   - [Army template](https://github.com/AzediZ/FUWG-Templates/issues/new?template=army.yml)
   - [Ship template](https://github.com/AzediZ/FUWG-Templates/issues/new?template=ship.yml)
   - [Plane template](https://github.com/AzediZ/FUWG-Templates/issues/new?template=plane.yml)
2. Fill in the name, your Discord name and the composition. Stats, notes, screenshots and doctrines are optional. Drag screenshots straight into the form.
3. Press **Create**. A bot adds it to the site and replies with a link, usually within two minutes.

You need a free GitHub account to submit.

- **Update a template:** edit your submission issue (the **...** menu on the first post, then **Edit**). The site updates itself.
- **Remove a template:** comment `/remove` on the submission issue. The submitter and repo maintainers can do this.

## How it works

- Each submission is a GitHub issue created from a form in `.github/ISSUE_TEMPLATE/`.
- `.github/workflows/submissions.yml` runs `scripts/process-event.mjs`, which turns the issue into `data/entries/<type>/<issue number>.json`, commits it and redeploys the site.
- `.github/workflows/pages.yml` builds `data/templates.json` from all the entry files and deploys the static site (`index.html`, `assets/`, `data/`) to GitHub Pages on every push to `main`.
- The site is plain HTML, CSS and JavaScript with no build step.

## Moderation

Submissions go live straight away. To require approval instead:

1. Go to **Settings → Secrets and variables → Actions → Variables** and add a repository variable `REQUIRE_APPROVAL` with the value `true`.
2. New submissions then wait until a maintainer adds the **approved** label to the issue.

To take something down yourself, comment `/remove` on its issue, add the **remove** label, or delete its file from `data/entries/`.

## Changing the forms

- Doctrine and role options are plain lists in `.github/ISSUE_TEMPLATE/army.yml`, `ship.yml` and `plane.yml`. Edit them if the game or the mod you play changes. The site's filters build themselves from whatever has been submitted.
- If you rename a field's `label`, update the matching line in `FIELD_LABELS` in `scripts/lib.mjs`.

## Previewing locally

```sh
node scripts/build-index.mjs
python3 -m http.server 8000
```

Then open http://localhost:8000.
