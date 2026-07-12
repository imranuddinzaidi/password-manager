import { exportCsv, previewCsv } from "../services/csv.js";
import { isSameOrigin, originFromUrl } from "../shared/domain.js";
import { parseFillRequest, parsePageContext } from "../shared/messages.js";
import { schemaAdapter } from "../shared/schema-adapter.js";
import { SyncEngine, type EncryptedSyncOperation, type QuarantineRecord, type StoredConflict, type SyncStorage, type SyncVaultAdapter } from "../services/sync-engine.js";
import type { RemoteObjectStore } from "../services/google-drive-provider.js";

let failures = 0;
async function test(name: string, action: () => void | Promise<void>): Promise<void> { try { await action(); console.log(`PASS ${name}`); } catch (error) { failures++; console.error(`FAIL ${name}: ${String(error)}`); } }
function equal(actual: unknown, expected: unknown): void { if (actual !== expected) throw new Error(`Expected ${String(expected)}, got ${String(actual)}`); }

async function run(): Promise<void> {
await test("HTTP(S) origin parser rejects privileged and malformed URLs", () => { equal(originFromUrl("https://accounts.example.com/path"), "https://accounts.example.com"); equal(originFromUrl("chrome://settings"), null); equal(originFromUrl("not a URL"), null); });
await test("exact-origin matcher rejects lookalikes and ports", () => { equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com/login"), true); equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com.attacker.test"), false); equal(isSameOrigin("https://accounts.example.com", "https://accounts.example.com:444"), false); });
await test("message parser rejects incomplete credential requests", () => { equal(parseFillRequest({ type: "fill-selected-credential", origin: "https://example.test", credential: { username: "a" } }), null); equal(parseFillRequest({ type: "fill-selected-credential", origin: "https://example.test", credential: { username: "a", password: "b" } })?.credential.password, "b"); equal(parsePageContext({ type: "page-context-response", origin: "https://example.test", hasUsernameField: true, hasPasswordField: true, topLevel: true })?.topLevel, true); });
await test("schema adapter rejects plaintext and unknown versions", () => { let rejected = false; try { schemaAdapter.parseEncryptedItemEnvelope({ formatVersion: 2, title: "secret" }); } catch { rejected = true; } equal(rejected, true); });
await test("CSV export prevents spreadsheet formula injection and parser handles quoted fields", () => { const source = exportCsv([{ id: "id", type: "login", title: "=danger", username: "u", password: "p", urls: ["https://example.test"], notes: "n", tags: [], favorite: false, createdAt: 0, updatedAt: 0, revision: 1, parentRevisionHash: null, lastWriterDeviceId: "device" }]); equal(source.includes("'=danger"), true); const preview = previewCsv("name,username,password,url,notes\n\"Example, Inc\",alice,secret,https://example.test,ok"); equal(preview.errors.length, 0); equal(preview.rows[0]?.title, "Example, Inc"); });
await test("sync remains safely offline with no configured Drive provider", async () => { const storage = memoryStorage(); const report = await new SyncEngine(storage, fakeVault(), null).sync(); equal(report.status, "offline"); equal(storage.snapshots, 0); });
await test("sync quarantines invalid remote objects, preserves a conflict, and only then advances cursor", async () => {
  const storage = memoryStorage(); const remote = fakeRemote(["bad", "conflict"]); const report = await new SyncEngine(storage, fakeVault(), remote).sync();
  equal(report.quarantined, 1); equal(report.conflicts, 1); equal(storage.quarantined.length, 1); equal(storage.conflicts.length, 1); equal(storage.cursor, "next-cursor"); equal(storage.snapshots, 1);
});
await test("failed upload leaves pending operations and prior cursor intact for a retry", async () => {
  const storage = memoryStorage(); storage.pending.push(fakeOperation("pending")); storage.cursor = "old-cursor"; const remote = fakeRemote([], true);
  let failed = false; try { await new SyncEngine(storage, fakeVault(), remote).sync(); } catch { failed = true; }
  equal(failed, true); equal(storage.pending.length, 1); equal(storage.cursor, "old-cursor");
});

if (failures > 0) throw new Error(`${failures} test(s) failed`);
}

function fakeOperation(operationId: string): EncryptedSyncOperation { return { formatVersion: 1, operationId, vaultId: "vault", nonce: "nonce", ciphertext: "ciphertext" }; }
function memoryStorage(): SyncStorage & { snapshots: number; pending: EncryptedSyncOperation[]; cursor: string | null; quarantined: QuarantineRecord[]; conflicts: StoredConflict[] } {
  const state = { snapshots: 0, pending: [] as EncryptedSyncOperation[], cursor: null as string | null, quarantined: [] as QuarantineRecord[], conflicts: [] as StoredConflict[] };
  return { ...state, async snapshot() { this.snapshots++; }, async listPendingOperations() { return [...this.pending]; }, async removePendingOperation(id) { this.pending = this.pending.filter((entry) => entry.operationId !== id); }, async getSyncCursor() { return this.cursor; }, async putSyncCursor(cursor) { this.cursor = cursor; }, async putLastSuccessfulSync() {}, async putConflict(conflict) { this.conflicts.push(conflict); }, async quarantine(record) { this.quarantined.push(record); } };
}
function fakeVault(): SyncVaultAdapter { return { isUnlocked: () => true, async decryptRemoteOperation(bytes) { const value = new TextDecoder().decode(bytes); if (value === "bad") throw new Error("authentication failed"); return fakeOperation(value); }, async mergeRemoteOperation(operation) { return operation.operationId === "conflict" ? { kind: "conflict", itemId: "item", localOperation: null, reason: "divergent-parent" } : { kind: "duplicate" }; }, async digest(bytes) { return `digest-${bytes.length}`; } }; }
function fakeRemote(objects: string[], failUpload = false): RemoteObjectStore { return { async authorize() {}, async listChanges() { return { cursor: "next-cursor", objectIds: objects }; }, async download(objectId) { return new TextEncoder().encode(objectId); }, async upload() { if (failUpload) throw new Error("network outage"); } }; }

void run().catch((error: unknown) => { throw error; });
