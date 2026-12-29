---
title: Where vendors publish guidance for agents
tags: vendors, skills, docs, sources
---

## Where vendors publish guidance for agents

A dated register of where each vendor's own agent skills, plugin or machine-readable docs were found. `agent-vendor-skills` reads this as the first place to look when a project adopts a vendor. Every row is a lead to confirm, since repositories move and licences change. Correct a row when you find it wrong, add one when you look a new vendor up, and put today's date on it.

"Marketplace" means listed in the official Claude Code plugin marketplace. A repository with no licence file can be read and followed but not forked into a project.

Last full check: 2026-11-21.

### Lookup order for a vendor not listed here

1. Docs or a skill inside the installed package, matched to its version.
2. The official plugin marketplace manifest.
3. A `skills` or `agent-skills` repository under the vendor's GitHub organisation.
4. `llms.txt` at the root of the vendor's docs site.
5. A skills directory search restricted to the vendor's organisation.

### Databases and data

| Vendor      | Repository                                   | Licence    | Marketplace | Docs index                |
| ----------- | -------------------------------------------- | ---------- | ----------- | ------------------------- |
| Supabase    | supabase/agent-skills                        | MIT        | yes         | supabase.com/llms.txt     |
| Neon        | neondatabase/agent-skills                    | Apache-2.0 | yes         | neon.com/llms.txt         |
| Prisma      | prisma/skills                                | MIT        | yes         | prisma.io/llms.txt        |
| Drizzle     | none found; a skill ships inside Drizzle Kit | -          | no          | orm.drizzle.team/llms.txt |
| PlanetScale | planetscale/database-skills                  | MIT        | yes         | planetscale.com/llms.txt  |
| Turso       | tursodatabase/agent-skills                   | MIT        | no          | docs.turso.tech/llms.txt  |
| Convex      | convex/agent-skills                          | Apache-2.0 | yes         | docs.convex.dev/llms.txt  |
| Upstash     | upstash/skills                               | MIT        | no          | upstash.com/llms.txt      |

### Accounts and sign-in

| Vendor      | Repository         | Licence         | Marketplace | Docs index               |
| ----------- | ------------------ | --------------- | ----------- | ------------------------ |
| Clerk       | clerk/skills       | no licence file | no          | clerk.com/llms.txt       |
| Better Auth | better-auth/skills | no licence file | no          | better-auth.com/llms.txt |
| Auth.js     | none found         | -               | no          | none found               |
| WorkOS      | workos/skills      | MIT             | yes         | workos.com/llms.txt      |
| Auth0       | auth0/agent-skills | Apache-2.0      | yes         | auth0.com/llms.txt       |

### Payments

| Vendor        | Repository                   | Licence    | Marketplace | Docs index                    |
| ------------- | ---------------------------- | ---------- | ----------- | ----------------------------- |
| Stripe        | stripe/ai                    | MIT        | yes         | docs.stripe.com/llms.txt      |
| Paddle        | PaddleHQ/paddle-agent-skills | Apache-2.0 | no          | developer.paddle.com/llms.txt |
| Polar         | polarsource/agent-toolkit    | MIT        | no          | polar.sh/llms.txt             |
| Lemon Squeezy | none found                   | -          | no          | none found                    |

### Email and messaging

| Vendor              | Repository                     | Licence | Marketplace | Docs index               |
| ------------------- | ------------------------------ | ------- | ----------- | ------------------------ |
| Resend              | resend/resend-skills           | MIT     | yes         | resend.com/llms.txt      |
| Postmark            | ActiveCampaign/postmark-skills | MIT     | no          | postmarkapp.com/llms.txt |
| Twilio and SendGrid | twilio/ai                      | MIT     | yes         | twilio.com/llms.txt      |

### Monitoring and analytics

| Vendor  | Repository                | Licence            | Marketplace | Docs index                  |
| ------- | ------------------------- | ------------------ | ----------- | --------------------------- |
| Sentry  | getsentry/sentry-for-ai   | MIT                | yes         | docs.sentry.io/llms.txt     |
| PostHog | PostHog/skills            | MIT                | yes         | posthog.com/llms.txt        |
| Datadog | datadog-labs/agent-skills | MIT and Apache-2.0 | yes         | docs.datadoghq.com/llms.txt |

### Hosting and infrastructure

| Vendor     | Repository                                       | Licence        | Marketplace | Docs index                         |
| ---------- | ------------------------------------------------ | -------------- | ----------- | ---------------------------------- |
| Vercel     | vercel/vercel-plugin                             | custom licence | yes         | vercel.com/llms.txt                |
| Cloudflare | cloudflare/skills                                | Apache-2.0     | yes         | developers.cloudflare.com/llms.txt |
| AWS        | aws/agent-toolkit-for-aws, awslabs/agent-plugins | Apache-2.0     | yes         | docs.aws.amazon.com/llms.txt       |

### Background work, files, content, search

| Vendor      | Repository                                                        | Licence         | Marketplace | Docs index           |
| ----------- | ----------------------------------------------------------------- | --------------- | ----------- | -------------------- |
| Inngest     | inngest/inngest-skills                                            | custom licence  | no          | inngest.com/llms.txt |
| Trigger.dev | triggerdotdev/skills, mirrored from skills inside its SDK package | no licence file | no          | trigger.dev/llms.txt |
| Uploadthing | none found                                                        | -               | no          | none found           |
| Sanity      | sanity-io/agent-toolkit                                           | MIT             | yes         | sanity.io/llms.txt   |
| Contentful  | contentful/skills                                                 | MIT             | no          | not confirmed        |
| Algolia     | algolia/skills                                                    | MIT             | no          | not confirmed        |

### Consent, i18n and AI

| Vendor                     | Repository                              | Licence                 | Marketplace | Docs index                      |
| -------------------------- | --------------------------------------- | ----------------------- | ----------- | ------------------------------- |
| c15t (consent management)  | c15t/c15t, with docs inside the package | Apache-2.0              | no          | c15t.com/llms.txt               |
| next-intl                  | none; an "AI agents" page in its docs   | MIT                     | no          | none found                      |
| Lingui, Paraglide, i18next | none found                              | -                       | no          | their docs sites serve llms.txt |
| OpenAI                     | openai/skills, `openai-docs`            | no repository licence   | no          | platform.openai.com/llms.txt    |
| Anthropic                  | anthropics/skills, `claude-api`         | per-skill licence files | no          | platform.claude.com/llms.txt    |
