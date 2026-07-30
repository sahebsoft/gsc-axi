# gsc-axi

AXI-compliant Google Search Console CLI.
Token-efficient [TOON](https://toonformat.dev/) output, contextual next-step suggestions, idempotent mutations, and flags that fail loudly instead of being silently dropped.

Built because the official [`gws`](https://github.com/googleworkspace/cli) Workspace CLI has no Search Console service, and its `<api>:<version>` escape hatch is an allowlist that rejects `searchconsole` and `webmasters`.

## Install

```bash
npm i -g gsc-axi
```

Or run it on demand with `npx -y gsc-axi`.

## Authentication

gsc-axi keeps no credential store of its own.
It reads the OAuth refresh token that `gws` already stores, mints its own access tokens, and caches them under `~/.cache/gsc-axi/`.
Re-authenticating gws re-authenticates gsc-axi.

```bash
npm i -g @googleworkspace/cli
gws auth login --scopes "...,https://www.googleapis.com/auth/webmasters"
```

Read-only work only needs `webmasters.readonly`.
The full `webmasters` scope adds exactly three capabilities: submit a sitemap, delete a sitemap, and add or remove a property.

Two things that bite:

- `--scopes` **replaces** the entire scope set rather than adding to it, so re-list your existing scopes or you silently lose them.
- `searchconsole.googleapis.com` must be enabled on the Google Cloud project backing those credentials.

## Commands

```
gsc-axi                                          # properties dashboard
gsc-axi sites
gsc-axi query <site> [--days 28] [--start] [--end] [--dim] [--limit 25] [--type web] [--filter d:op:val]
gsc-axi sitemaps <site>
gsc-axi sitemaps submit <site> <sitemap-url>
gsc-axi sitemaps delete <site> <sitemap-url> --yes
gsc-axi inspect <site> <url>
gsc-axi api <path> [--method] [--body '<json>']
```

Pass a bare domain and gsc-axi resolves it to the real property identifier (`sc-domain:example.com` or a URL prefix), echoing the resolved `site:` back so you can see which one answered.

## API coverage

The Search Console API is 11 methods total.
Six have dedicated commands, four are reachable through `api`, and one is dead upstream.

| Method | Command |
| --- | --- |
| `sites.list` | `sites` |
| `searchanalytics.query` | `query` |
| `sitemaps.list` | `sitemaps` |
| `sitemaps.submit` | `sitemaps submit` |
| `sitemaps.delete` | `sitemaps delete` |
| `urlInspection.index.inspect` | `inspect` |
| `sites.get`, `sites.add`, `sites.delete`, `sitemaps.get` | `api` |
| `urlTestingTools.mobileFriendlyTest` | retired by Google, returns 400 |

There is **no** endpoint for the Page Indexing (coverage) report.
To find index problems in bulk, pull top pages with `query <site> --dim page` and run `inspect` over them.

## Notes that save a debugging session

- Search Console finalizes data on a ~2 day lag, so date windows default to ending at `today-2`.
- A property at `siteUnverifiedUser` returns 403 on every data call. Verification is a property permission set in the Search Console UI, not an OAuth scope, so no re-auth fixes it.
- In `sitemaps`, `lastDownloaded` is when Google actually refetched the file, and is the field that reveals an abandoned sitemap. `lastSubmitted` only records first registration and is often years stale on healthy sitemaps.
- The sitemap `indexed` count is no longer populated by Google. Do not read `0` as an indexing problem.
- Sitemap error and warning counts come from the API, but per-issue detail is UI-only.
- URL inspection is quota-capped at 2000/day and 600/minute per property.

## Agent skill

`skills/gsc-axi/SKILL.md` is generated from the CLI's own description and help text, so it cannot drift.

```bash
npm run build:skill    # regenerate
npm run check:skill    # fail if the committed copy is stale
```

## Development

```bash
npm install
npm run build
npm run dev -- query example.com --days 7
```

## License

MIT
