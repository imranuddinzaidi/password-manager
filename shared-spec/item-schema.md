# Item schema

The JSON Schema files in `shared-core/schemas/` are normative. Login and secure-note payloads are encrypted canonical JSON.

Login fields: `id`, `type:"login"`, title, username, password, ordered URLs, notes, ordered tags, favorite flag, created/updated timestamps, revision, parent revision hash or null, and last writer device ID. Secure notes use `type:"secure-note"`, title, content, `format` (`plain` or `markdown`), tags, favorite, and the same revision metadata. Custom fields are reserved and must be explicitly versioned.

Titles, usernames, passwords, URLs, notes, note content, tags, favorites, and custom fields must never be copied to an envelope, filename, manifest, log, or persistent plaintext index. Markdown is data only: clients sanitize it and never execute HTML/scripts.
