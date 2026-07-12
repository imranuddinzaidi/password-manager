# Known limitations

- This bootstrap is not production-ready and must not hold important credentials.
- The current platform projects are scaffolds; they do not implement a real encrypted vault, recovery, imports/exports, OAuth, Drive synchronization, or autofill.
- Cryptographic vectors define the contract, but must be verified by platform cryptography adapters before enabling vault creation.
- Browser JavaScript cannot reliably zero memory; implementations must minimize secret copies and clear references when locked.
- A fully compromised OS, browser, extension, or device can expose secrets after vault unlock.
