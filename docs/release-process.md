# Release process

Development artifacts must be labelled experimental. Before a release candidate: verify clean builds and shared vectors, dependency/license/secret scans, threat model, recovery and corruption tests, signed artifact procedure, and independent crypto, Android, browser-extension, and penetration reviews. Block release for unresolved critical or high-severity findings. Never call an artifact production-ready before these gates pass.
