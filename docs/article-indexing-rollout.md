# Ring Society Article Indexing Rollout

## Scope and current state

The remote-main code already approves seven guides: the buying guide, settings and styles, choosing a jeweler, hidden halos, natural versus lab-grown diamonds, diamond shape, and diamond clarity. This pending code release retains those seven unchanged and adds **only** the following three existing guides, after their required copy corrections are complete and reviewed:

| Row | Published Sanity ID | Canonical path |
| --- | --- | --- |
| 9 | `post-go-big-or-shop-small` | `/guides/big-box-vs-local-vs-online-jewelers` |
| 14 | `post-how-to-find-her-ring-size` | `/guides/how-to-find-her-ring-size` |
| 15 | `post-what-drives-diamond-pricing` | `/guides/what-drives-diamond-pricing` |

On December 3, 2026, the three reviewed records were published to the production Sanity dataset with `seo.noIndex: false`. A real production build against that published dataset succeeded and generated ten checked article artifacts. Sanity publication or a local build alone does not establish live indexing: verify the deployed HTML and headers after release. Never use fixtures, mocks, or overrides to bypass the guarded build, which requires **all ten** approved published records to meet every guard, including explicit `seo.noIndex: false`.

The generated `dist/` is ignored build output, not a source artifact. Always regenerate it with the guarded production build and verify its ten-guide scope before deployment; never deploy stale output.

The following are **held**, excluded from all indexing allowlists, static artifacts, and indexable routes even if a CMS record's flag is incorrectly set to false. Their existing content and noindex protections must remain unchanged unless separately authorized and reviewed:

| Row | Published Sanity ID | Canonical path |
| --- | --- | --- |
| 10 | `post-ideal-diamond-cut` | `/guides/ideal-diamond-cut` |
| 12 | `post-engagement-ring-budgets` | `/guides/engagement-ring-budgets` |
| 13 | `post-4cs-of-diamonds` | `/guides/4cs-of-diamonds` |
| 16 | `post-most-popular-trending-ring-styles-2026` | `/guides/engagement-ring-trends-2026` |

## Design and protections

The build reads each matching **published** Sanity post from project `p1o8iwkt`, production dataset, and renders its actual mapped body in the existing React article template. Each canonical route gets its own content-bearing HTML, title, description, canonical, social tags, Article and Organization structured data, and public hydration snapshot. The initial client render is seeded only when the snapshot's slug, canonical path, host, and required data match the actual route. The snapshot and HTML remain on the same build-time content revision; SPA navigation retains the CMS cache and hostname/noindex checks.

The build fails closed for an unavailable or non-unique published post, wrong slug, a `noIndex` value other than explicit `false`, an invalid/mismatched supplied canonical path, missing title/excerpt/hero, empty or non-substantive body, missing metadata, or mismatched rendered metadata/schema. A missing CMS canonical override defaults to that guide's exact `/guides/<slug>` path. A failed regeneration removes the entire generated article directory rather than leaving stale or partial artifacts.

Only `ringsociety.com` receives indexable responses for the ten exact clean guide paths. Slash, `index`, and `index.html` aliases redirect to their clean canonical URLs with a noindex header. Held and other unapproved guides, home, legal and SMS pages, preview/noncanonical hosts, direct `/approved-articles/` artifacts and the metadata-only API retain their protections; existing lead forms and the API are unchanged. The common HTML shell and default robots.txt stay blocked. On the canonical host only, robots.txt permits each exact approved guide and `/assets/`, with `Disallow: /` for everything else. Do not submit an XML sitemap at this stage.

## Editorial update and deployment sequence

1. With separate CMS authorization, apply and review the required copy corrections to **rows 9, 14, and 15 only**, and confirm their approved SEO titles and descriptions and approved editorial photo placements and alt text. Check the pricing guide's market-specific claims against current sources. Preserve existing slugs, canonical paths, heroes, original instructional graphics and mobile variants, related links, sources, sidebars, and unrelated fields. Review existing drafts before overwriting and preserve unrelated edits. Do not stage or publish held rows 10, 12, 13, or trends for this release.
2. Review the corrected three for article text, graphics and editorial photos, accessible table structure, responsive image references, SEO, and intended end matter. Before publication, separately verify that the deployed site protects these three from indexing; repository configuration is not proof of deployed state. When corrections are approved and publication is separately authorized, publish only the three with their approved metadata and `seo.noIndex: false`, keeping route-level protections until the website release. Re-query the **published** perspective by exact ID and slug; confirm unique records, exact canonical paths, corrected content/metadata and intact assets. Verify the existing seven remain valid and the held records remain protected and noindexed.
3. Run the real `pnpm build` against the actual published production dataset, with no fixtures, overrides or bypasses. Verify it succeeds and generates exactly ten distinct HTML artifacts, then inspect the actual generated output and robots files. Ensure each new page has its own corrected substantive body, correct title, description, canonical, OG/Twitter image and metadata, Article schema, and matching hydration snapshot; verify original graphic/mobile asset references, editorial photos, hero, tables and lead form markup. Test the existing seven too. **Sanity publication alone does not refresh static search copy.** Each browser snapshot and raw HTML remain on the deployed build's content revision.
4. After code review and separate release authorization, commit/merge/deploy the exact reviewed change. Check deployed canonical initial raw HTML and response headers for all ten using normal visitor, search and social User-Agents. Check robots allows exactly those ten and assets on the canonical host, and disallows everything else. Check all held guides and a random unapproved guide, preview/noncanonical hosts, home, legal, aliases, API, direct artifacts and unknown routes retain their expected protections and status behavior. Verify desktop/mobile layout, responsive graphics, hero/cards, sticky table labels, JavaScript initialization and navigation without live lead submissions. If a check fails, halt and remediate before considering the release complete.

To revoke indexing for a deployed static page, restore its CMS noindex flag **and** change deployment-level protections or remove the approved route, then redeploy. A CMS flag alone cannot instantly revoke already deployed static HTML.

## Guardrails

Do not broaden the slug or host allowlist without separate approval. Leave `app.ringsociety.com`, Reflect, domain redirects, the paused desktop hero-height change, legal routes, the legacy SMS launcher and every lead-form integration untouched. Sources and body-level Related Guides remain in their existing closed Article End Matter accordions; article-specific source presentation remains unchanged. Other articles remain noindexed until separately authorized and editorially approved.
