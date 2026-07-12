# Import and export specification

Supported import sources are generic, Chrome, Firefox, Bitwarden, LastPass, 1Password, and practical KeePass CSV, plus user field mapping. Parsers are isolated, UTF-8 and quote-aware, size-limited, never execute input, normalize URLs, preserve notes/folders where possible, report malformed rows, and clear temporary buffers where practical. Import preview must show mappings, invalid rows, duplicates, and explicit actions; never silently merge.

Encrypted backup contains validated V1 header, encrypted objects, tombstones, manifest, needed device metadata, migration metadata, and integrity data. Restore rejects future versions/corruption, requires confirmation, makes a local encrypted safety backup where possible, and never destructively partially restores.

CSV/JSON exports require recent authentication, a prominent plaintext warning and deliberate confirmation, user destination, safe filename, and formula-injection escaping for cells beginning `=`, `+`, `-`, or `@`. Plaintext exports are never automatic or uploaded automatically.
