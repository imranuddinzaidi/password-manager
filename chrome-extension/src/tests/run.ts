import { exportCsv, previewCsv } from "../services/csv.js";
import { isSameOrigin, originFromUrl } from "../shared/domain.js";
import { parseFillRequest, parsePageContext } from "../shared/messages.js";
import { schemaAdapter } from "../shared/schema-adapter.js";

let failures = 0;
async function test(name: string, action: () => void | Promise<void>): Promise<void> { try { await action(); console.log(`PASS ${name}`); } catch (error) { failures++; console.error(`FAIL ${name}: ${String(error)}`); } }
function equal(actual: unknown, expected: unknown): void { if (actual !== expected) throw new Error(`Expected ${String(expected)}, got ${String(actual)}`); }

async function run(): Promise<void> {
await test("HTTP(S) origin parser rejects privileged and malformed URLs", () => { equal(originFromUrl("https://accounts.example.com/path"), "https://accounts.example.com"); equal(originFromUrl("chrome://settings"), null); equal(originFromUrl("not a URL"), null); });
await test("exact-origin matcher rejects lookalikes and ports", () => { equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com/login"), true); equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com.attacker.test"), false); equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com:444"), false); });
await test("message parser rejects incomplete credential requests", () => { equal(parseFillRequest({ type: "fill-selected-credential", origin: "https://example.test", credential: { username: "a" } }), null); equal(parseFillRequest({ type: "fill-selected-credential", origin: "https://example.test", credential: { username: "a", password: "b" } })?.credential.password, "b"); equal(parsePageContext({ type: "page-context-response", origin: "https://example.test", hasUsernameField: true, hasPasswordField: true, topLevel: true })?.topLevel, true); });
await test("schema adapter rejects plaintext and unknown versions", () => { let rejected = false; try { schemaAdapter.parseEncryptedItemEnvelope({ formatVersion: 2, title: "secret" }); } catch { rejected = true; } equal(rejected, true); });
await test("CSV export prevents spreadsheet formula injection and parser handles quoted fields", () => { const source = exportCsv([{ id: "id", type: "login", title: "=danger", username: "u", password: "p", urls: ["https://example.test"], notes: "n", tags: [], favorite: false, createdAt: 0, updatedAt: 0, revision: 1, parentRevisionHash: null, lastWriterDeviceId: "device" }]); equal(source.includes("'=danger"), true); const preview = previewCsv("name,username,password,url,notes\n\"Example, Inc\",alice,secret,https://example.test,ok"); equal(preview.errors.length, 0); equal(preview.rows[0]?.title, "Example, Inc"); });

if (failures > 0) throw new Error(`${failures} test(s) failed`);
}

void run().catch((error: unknown) => { throw error; });
