# Ring Society Article Indexing Rollout

## Scope and current state

This pending code change is based on the Top Guides fix and retains the ten previously authorized guides: the buying guide, settings and styles, choosing a jeweler, hidden halos, natural versus lab-grown diamonds, diamond shape, diamond clarity, big-box versus local versus online jewelers, ring size, and diamond pricing. It adds **only** the following existing guide to the indexing allowlists and static routing:

| Row | Published Sanity ID | Canonical path |
| --- | --- | --- |
| 13 | `post-4cs-of-diamonds` | `/guides/4cs-of-diamonds` |

The existing published 4Cs record is legacy content and remains `seo.noIndex: true` until the separately coordinated refresh is published. It is not a preview of the approved draft. Before that publication this code's guarded production build is expected to fail, and it must not be deployed. Local tests use synthetic data only; those tests are not a production build or editorial preview.

On December 3, 2026, the previously reviewed records for rows 9, 14 and 15 were published with `seo.noIndex: false`; a production build at that earlier ten-guide revision succeeded. That historical result does not validate this new eleven-guide revision or establish what is currently deployed. The generated `dist/` is ignored build output, not a source artifact. Never deploy stale output, or use fixtures, mocks or overrides to bypass the real guarded build.

The following guides remain **held**, excluded from every indexing allowlist, static artifact and indexable route even if their CMS flags are incorrectly set to false:

| Row | Published Sanity ID | Canonical path |
| --- | --- | --- |
| 10 | `post-ideal-diamond-cut` | `/guides/ideal-diamond-cut` |
| 12 | `post-engagement-ring-budgets` | `/guides/engagement-ring-budgets` |
| 16 | `post-most-popular-trending-ring-styles-2026` | `/guides/engagement-ring-trends-2026` |

## Design and protections

The build reads each matching **published** Sanity post from project `p1o8iwkt`, production dataset, and renders its actual mapped body in the existing React article template. Each canonical route gets its own content-bearing HTML, title, description, canonical, social tags, Article and Organization structured data, and public hydration snapshot. The initial client render is seeded only when the snapshot's slug, canonical path, host and required data match the actual route. The snapshot and HTML remain on the same build-time content revision; SPA navigation retains the CMS cache and hostname/noindex checks.

The build fails closed for an unavailable or non-unique published post, wrong slug, a `noIndex` value other than explicit `false`, an invalid/mismatched supplied canonical path, missing title/excerpt/hero, empty or non-substantive body, missing metadata, or mismatched rendered metadata/schema. A missing CMS canonical override defaults to that guide's exact `/guides/<slug>` path. A failed regeneration removes the entire generated article directory rather than leaving stale or partial artifacts. All eleven approved records must pass.

After this code is deployed, only `ringsociety.com` should receive indexable responses for the eleven exact clean guide paths. Slash, `index` and `index.html` aliases redirect to their clean canonical URLs with a noindex header. Held and other unapproved guides, home, legal and SMS pages, preview/noncanonical hosts, direct `/approved-articles/` artifacts and the metadata-only API retain their existing protections; existing lead forms and the API are unchanged. The common HTML shell and default robots.txt stay blocked. On the canonical host only, robots.txt permits each exact approved guide and `/assets/`, with `Disallow: /` for everything else. There is no project sitemap. Do not submit an XML sitemap at this stage.

The inherited catch-all can rewrite unknown paths to the SPA shell with a success status rather than a true HTTP 404; this change does not alter that unrelated behavior. Verify deployed responses and address any required missing-route status correction separately. The exact 4Cs canonical route is configured as a static-file rewrite, and its aliases as 308 redirects.

## Editorial update and deployment sequence

1. The release coordinator should first confirm that the currently deployed site still protects 4Cs from indexing and determine the state of the preceding ten-guide release and pending Top Guides fix. Repository configuration does not prove deployed state. Review the separately staged 4Cs draft and approved metadata, preserving its exact slug and canonical path, images, responsive graphics, accessibility and relevant end matter. Do not alter held guides.
2. When the refreshed 4Cs content is approved and publication is authorized, publish only that record with its approved metadata and `seo.noIndex: false` while the deployed route-level protections remain in place. Re-query the **published** perspective by exact ID and slug and confirm one matching record, the corrected content and metadata, `/guides/4cs-of-diamonds`, intact assets and the explicit flag. Verify that the prior ten remain valid and the held records remain protected. A CMS publication by itself does not regenerate static search copy.
3. Integrate the prerequisite Top Guides commit and this change in the intended order, or rebase this change onto the merged equivalent. Run the real `pnpm build` against the actual published production dataset, with no fixtures, overrides or bypasses. Confirm it succeeds and generates exactly eleven distinct HTML artifacts and the correct robots files. Inspect the 4Cs raw HTML for its refreshed substantive body, title, description, canonical, OG/Twitter image and metadata, Article schema and matching hydration snapshot; verify images, graphics and form markup. Recheck the prior ten. Each generated snapshot and raw HTML remains on that build's content revision.
4. Following review and the coordinator's release decision, deploy the exact reviewed code and fresh successful build. Verify each canonical response's status, raw initial HTML and headers with ordinary, search and social user agents. Confirm the 4Cs canonical URL and metadata, eleven exact robots allowances and assets, and no other guide allowances. Check held and unknown guides, noncanonical/preview hosts, home, legal, aliases, API and direct artifacts for their expected protections and status behavior. Verify desktop/mobile layout, responsive graphics and JavaScript initialization without submitting lead forms. Halt and remediate any failure; neither a local test nor a build proves live indexing.

To revoke indexing for a deployed static page, restore its CMS noindex flag **and** change deployment-level protections or remove the approved route, then redeploy. A CMS flag alone cannot instantly revoke already deployed static HTML.

## Guardrails

Do not broaden the slug or host allowlist without separate approval. Leave `app.ringsociety.com`, Reflect, domain redirects, the paused desktop hero-height change, legal routes, the legacy SMS launcher and every lead-form integration untouched. Sources and body-level Related Guides remain in their existing closed Article End Matter accordions; article-specific source presentation remains unchanged. Other articles remain noindexed until separately authorized and editorially approved.
