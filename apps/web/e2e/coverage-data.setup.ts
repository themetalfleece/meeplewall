import { test as setup } from "./browser";
import { storeCoverageData } from "./coverage-data";

// Runs once before the coverage suites (`playwright.config.ts`), and never for the others.
setup(
  "stores the coverage suites' games and collections",
  async ({ seededDatabase }) => {
    await storeCoverageData(seededDatabase);
  }
);
