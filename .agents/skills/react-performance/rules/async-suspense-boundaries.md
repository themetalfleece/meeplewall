---
title: Stream around a slow read
impact: CRITICAL
tags: waterfalls, rsc, suspense
---

## Strategic Suspense boundaries

A slow server read inside the page shell delays the whole page. Behind a Suspense boundary it delays only itself, and the rest streams immediately.

Put any async Server Component that performs an upstream or API read beneath a focused boundary, so a cold upstream or a cache miss streams existing fallback UI rather than holding the shell.

The usual shape is a server wrapper component that runs the read beneath a boundary and hands the result to the client component as initial data, after which React Query owns refreshes.

The boundary should wrap the smallest subtree that actually depends on the read. A boundary around the whole page buys nothing.
