# Workspace Brief

The API builds factual workspace summaries from organization-scoped telemetry. It reports current and previous counts for events, errors, sessions and active users, plus available error details. The snapshot uses the viewer timezone and a completed-minute cutoff.

- `POST /api/meta/brief/workspace` requires a user session and an `X-Organization-Id` for an active membership. A successful response reports `meta.source: "local"` and includes the factual summary in `brief`.
- `POST /api/meta/brief/ack` accepts the request ID, snapshot hash and project watermarks from that summary. It validates the metadata against the API process that served it and rechecks access before writing acknowledgement watermarks.
- The API builds summaries on demand. Existing brief history and acknowledgement data remain in PostgreSQL.
