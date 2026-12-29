import type { StorageOptions } from "../storage.js";

/**
 * The compose minio and its `meeplewall` bucket from `docker-compose.yml`. The
 * storage suites run against it locally and in CI alike; its credentials are
 * the local stack's, not a secret. Tests only.
 */
export const COMPOSE_STORAGE_OPTIONS: StorageOptions = {
  endpoint: "http://localhost:9000",
  accessKeyId: "minioadmin",
  secretAccessKey: "minioadmin",
  bucket: "meeplewall",
  publicBaseUrl: "http://localhost:9000/meeplewall",
  forcePathStyle: true,
};
