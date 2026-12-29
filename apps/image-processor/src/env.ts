import type { StorageOptions } from "@meeplewall/storage/storage";
import {
  type ErrorReportingConfig,
  errorReportingEnvironmentShape,
  toErrorReportingConfig,
} from "@meeplewall/worker-runtime/error-reporting";
import { LOG_LEVELS, type LogLevel } from "@meeplewall/worker-runtime/logger";
import { z } from "zod";

// The only module that reads process.env. Every variable is documented in
// apps/image-processor/.env.example, and every one is required except the Sentry ones.

const serviceEnvironmentSchema = z.object({
  DATABASE_URL: z.string().min(1),
  // createStorage validates the values themselves.
  STORAGE_ENDPOINT: z.string(),
  STORAGE_ACCESS_KEY_ID: z.string(),
  STORAGE_SECRET_ACCESS_KEY: z.string(),
  STORAGE_BUCKET: z.string(),
  STORAGE_PUBLIC_BASE_URL: z.string(),
  STORAGE_FORCE_PATH_STYLE: z.stringbool(),
});

const workerEnvironmentSchema = serviceEnvironmentSchema.extend({
  ...errorReportingEnvironmentShape,
  WEB_INTERNAL_URL: z.url({ protocol: /^https?$/ }),
  INTERNAL_REVALIDATE_SECRET: z
    .string()
    .min(32, "must be at least 32 characters"),
  IMAGE_PROCESSOR_HEALTH_PORT: z.coerce.number().int().min(1).max(65_535),
  LOG_LEVEL: z.enum(LOG_LEVELS),
});

type Environment = Record<string, string | undefined>;

/** The backing services: Postgres and the bucket. */
export interface ServiceConfig {
  databaseUrl: string;
  storage: StorageOptions;
}

/** Everything the worker process needs. */
export interface WorkerConfig extends ServiceConfig {
  webInternalUrl: string;
  revalidateSecret: string;
  healthPort: number;
  logLevel: LogLevel;
  errorReporting: ErrorReportingConfig;
}

function toServiceConfig(
  values: z.output<typeof serviceEnvironmentSchema>
): ServiceConfig {
  return {
    databaseUrl: values.DATABASE_URL,
    storage: {
      endpoint: values.STORAGE_ENDPOINT,
      accessKeyId: values.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: values.STORAGE_SECRET_ACCESS_KEY,
      bucket: values.STORAGE_BUCKET,
      publicBaseUrl: values.STORAGE_PUBLIC_BASE_URL,
      forcePathStyle: values.STORAGE_FORCE_PATH_STYLE,
    },
  };
}

/**
 * Parses the worker's variables out of `environment`.
 *
 * @throws Error naming every missing or malformed variable, never its value.
 */
export function parseWorkerConfig(environment: Environment): WorkerConfig {
  const result = workerEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`
    );
    throw new Error(`Invalid environment. ${problems.join("; ")}`);
  }

  return {
    ...toServiceConfig(result.data),
    webInternalUrl: result.data.WEB_INTERNAL_URL,
    revalidateSecret: result.data.INTERNAL_REVALIDATE_SECRET,
    healthPort: result.data.IMAGE_PROCESSOR_HEALTH_PORT,
    logLevel: result.data.LOG_LEVEL,
    errorReporting: toErrorReportingConfig(result.data),
  };
}

/** The worker's configuration from `process.env`. Throws when any required variable is missing. */
export function loadWorkerConfig(): WorkerConfig {
  return parseWorkerConfig(process.env);
}

/** True under CI, where a suite must fail rather than skip when a service is missing. */
export function isContinuousIntegration(): boolean {
  return process.env.CI !== undefined;
}
