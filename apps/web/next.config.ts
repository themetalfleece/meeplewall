import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import {
  type SentryBuildOptions,
  withSentryConfig,
} from "@sentry/nextjs/config";
import {
  checkBuildEnvironment,
  deploymentIdFrom,
  sentryUploadFrom,
} from "./src/lib/config/env";
import { securityHeaders } from "./src/lib/security/security-headers";
import { HTML_LIMITED_BOTS } from "./src/lib/seo/html-limited-bots";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

// A deployed build must carry the real Turnstile site key, and a Sentry DSN given must be one; this
// fails `next build` otherwise.
checkBuildEnvironment(process.env);

const nextConfig: NextConfig = {
  output: "standalone",
  // Trace from the repo root so the standalone bundle includes the workspace packages.
  outputFileTracingRoot: REPO_ROOT,
  cacheComponents: true,
  partialPrefetching: true,
  // Memoises components and hooks at build time (see the react-performance skill).
  reactCompiler: true,
  poweredByHeader: false,
  // Every response, pages, route handlers, public files and the proxy's own answers alike.
  // Next evaluates this at build, so `next build` sends HSTS and `next dev` does not.
  headers: async () => [
    {
      source: "/:path*",
      headers: securityHeaders({
        isProduction: process.env.NODE_ENV === "production",
      }),
    },
  ],
  // Chunks load with CORS, so once they come from another origin (an asset host, a CDN) an error
  // thrown in one keeps its message and stack, in the console and in any error a component logs
  // through `logError`, rather than an opaque "Script error.". The app sets no global error
  // handler. Served from the site's own origin, as now, it changes nothing.
  crossOrigin: "anonymous",
  // Workspace packages that export TypeScript or CSS source rather than a built dist/. The UI
  // package's fonts call next/font, which only Next's compiler can run.
  transpilePackages: ["@meeplewall/ui"],
  // Setting this replaces Next's default list, so the shared one extends that list. The proxy
  // reads the same one.
  htmlLimitedBots: HTML_LIMITED_BOTS,
  // The nextjs skill and apps/web/AGENTS.md already carry these rules.
  agentRules: false,
  // Next preloads the CSS of the root not-found page and of every prefetched route as <link> tags,
  // which the current page never applies, so Chrome logs "preloaded but not used" warnings.
  // Inlining the CSS as <style> tags removes those preloads; the smoke checks require a clean
  // console. The cost is that returning visitors cannot reuse a cached stylesheet.
  experimental: {
    inlineCss: true,
    // Off, or `next dev` writes an upgrade-reminder block into apps/web/AGENTS.md on every run.
    agentUpgrade: false,
  },
};

// The optional GIT_COMMIT_SHA build arg: assets get `?dpl=<sha>`, and a page from another build
// reloads instead of applying this build's payload. Next's type takes no undefined here.
const deploymentId = deploymentIdFrom(process.env);
if (deploymentId !== undefined) {
  nextConfig.deploymentId = deploymentId;
}

// Sentry's build steps. Only a build given SENTRY_AUTH_TOKEN (a BuildKit secret in the image)
// uploads source maps, as the release of the deployed commit; any other build uploads nothing,
// injects no debug ids, creates no release and prints nothing. Either way the browser's source maps
// are deleted from the output, nothing is sent to Sentry about the build itself, and the server's
// dependencies are not rewritten for tracing, which is off, nor is the route list written into the
// browser's instrumentation file for naming traces. The SDK's debug logging and tracing code,
// neither ever on here, are left out of every bundle. Sentry's types take no undefined, so the
// upload's fields are assigned only when it runs.
const sentryUpload = sentryUploadFrom(process.env);
const isUploading = sentryUpload !== undefined;
const sentryRelease: NonNullable<SentryBuildOptions["release"]> = {
  create: isUploading,
  finalize: isUploading,
};
if (deploymentId !== undefined) {
  sentryRelease.name = deploymentId;
}
const sentryBuildOptions: SentryBuildOptions = {
  release: sentryRelease,
  sourcemaps: {
    upload: isUploading,
    injectDebugIds: isUploading,
    delete: true,
  },
  telemetry: false,
  silent: !isUploading,
  buildTimeInstrumentation: false,
  routeManifestInjection: false,
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
  },
};
if (sentryUpload !== undefined) {
  sentryBuildOptions.org = sentryUpload.org;
  sentryBuildOptions.project = sentryUpload.project;
  sentryBuildOptions.authToken = sentryUpload.authToken;
}

export default withSentryConfig(nextConfig, sentryBuildOptions);
