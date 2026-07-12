# Migration specification

Every format change has a new integer version, schema change, migration implementation, test vectors, compatibility matrix, and rollback behavior. Clients make an encrypted local safety snapshot, validate source and target, retain the previous valid manifest generation, and only commit verified output. Migration must be idempotent or resume-safe.

V1 clients reject future versions without modifying the vault and report an actionable error. They never auto-downgrade. Failed migration, wrong password, OAuth failure, missing remote objects, or corruption must preserve the current local vault rather than reset it.
