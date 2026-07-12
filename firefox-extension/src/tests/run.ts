import { runSelfChecks } from "./self-checks.js";

const results = await runSelfChecks();
for (const result of results) {
  console.log(`${result.passed ? "PASS" : "FAIL"}: ${result.name}`);
}
if (results.some((result) => !result.passed)) throw new Error("One or more self-checks failed.");
