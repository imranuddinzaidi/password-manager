# Autofill specification

Autofill is local and user-triggered in V1. It never automatically submits a form, sends a network request in the autofill path, or provides the full vault to a content script. Clients parse URL origins; substring matching is prohibited. They distinguish scheme, hostname, registrable domain, subdomain, port, and origin. A saved `accounts.example.com` must reject `accounts.example.com.attacker.test`.

Cross-origin iframe filling is forbidden. The UI shows the target origin and requires credential selection, warning for suspicious mismatch. Browser content scripts run isolated, validate their origin, use narrowly typed messages, detect likely username/password fields without collecting unrelated page content, and receive only the selected credential. Android matches package/domain using locally encrypted data, may require configured device authentication, and does not sync during a response.
