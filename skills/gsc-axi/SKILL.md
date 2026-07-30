---
name: gsc-axi
description: "Read and manage Google Search Console through the gsc-axi CLI - properties, search analytics (clicks, impressions, CTR, average position), top queries and pages, sitemaps, and URL index inspection. Use whenever a task touches Search Console or organic search performance: how a site ranks, which queries or pages drive traffic, why a URL is or is not indexed, canonical problems, or submitting and checking sitemaps."
user-invocable: false
author: sahebsoft
---

# gsc-axi

Agent ergonomic Google Search Console CLI. Prefer this over raw API calls for Search Console operations.

You do not need gsc-axi installed globally - invoke it with `npx -y gsc-axi <command>`.
If gsc-axi output shows a follow-up command starting with `gsc-axi`, run it as `npx -y gsc-axi ...` instead.

## Authentication

gsc-axi has no credential store of its own. It reads the OAuth refresh token that the
[`gws`](https://github.com/googleworkspace/cli) CLI already stores, mints its own access tokens, and caches
them under `~/.cache/gsc-axi/`.

Setup, once:

1. `npm i -g @googleworkspace/cli`
2. `gws auth login --scopes "...,https://www.googleapis.com/auth/webmasters"`
   Read-only work needs `webmasters.readonly` instead; the full `webmasters` scope only adds sitemap
   submit/delete and property add/remove.
   `--scopes` **replaces** the whole scope set, so re-list any existing scopes or you silently lose them.
3. Enable `searchconsole.googleapis.com` on the Google Cloud project backing those credentials.

If a command fails with an auth or scope error, ask the user to run `gws auth login` themselves - it needs a browser.

## When to use

Use gsc-axi whenever a task touches organic search performance: reporting clicks, impressions, CTR, or
average position; finding top queries or top landing pages; comparing date ranges; diagnosing why a URL is
not indexed; checking canonical conflicts; or listing, submitting, and deleting sitemaps.

## Workflow

1. Run `npx -y gsc-axi` with no arguments for the property list and suggested next commands.
2. Pass a bare domain and gsc-axi resolves it to the real property identifier (`sc-domain:example.com` or a
   URL prefix). Every response echoes the resolved `site:` so you can see which one answered.
3. `query <site>` with no `--dim` returns totals; add `--dim query`, `--dim page`, or `--dim date` to break
   it down. Dimensions combine: `--dim page,device`.
4. `inspect <site> <url>` for a single URL's index status; it flags when Google picked a different canonical
   than the page declares.
5. Every response ends with contextual next-step hints under `help:` - follow them.

## Commands

```
commands[6]:
  (none)=properties dashboard, sites, query, sitemaps, inspect, api
```

Installed copies also inherit the SDK built-in `update` command.

Run `npx -y gsc-axi --help` for global flags, or `npx -y gsc-axi <command> --help` for per-command usage.

## Tips

- Output is TOON-encoded and token-efficient; pipe through grep/head only when a list is very long.
- Search Console finalizes data on a ~2 day lag, so date windows default to ending at `today-2`. A window
  ending today looks artificially small.
- `query` with a `--dim` also returns property-wide `totals:`, so you do not need a second call to learn
  what share the listed rows represent.
- A property at `siteUnverifiedUser` returns 403 on every data call. Verification is a property permission
  set in the Search Console UI, not an OAuth scope, so no re-auth fixes it.
- In `sitemaps`, `lastDownloaded` is when Google actually refetched the file and is the field that reveals
  an abandoned sitemap. `lastSubmitted` only records first registration and is often years stale on healthy
  sitemaps. The `indexed` count is no longer populated by Google; do not read `0` as an indexing problem.
- Sitemap error and warning **counts** come from the API, but the per-issue detail is UI-only.
- `sitemaps delete` requires `--yes`. Deleting one that is not registered is a no-op, not an error.
- The Search Console API has no endpoint for the Page Indexing (coverage) report. To find index problems in
  bulk, pull top pages with `query <site> --dim page` and run `inspect` over them.
- Use `api` for the four methods without a dedicated command: `sites.get`, `sites.add`, `sites.delete`, and
  `sitemaps.get`.
- URL inspection is quota-capped at 2000/day and 600/minute per property; batch inspections deliberately.
