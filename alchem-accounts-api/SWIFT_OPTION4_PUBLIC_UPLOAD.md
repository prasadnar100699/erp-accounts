# SWIFT upload — Option 4 (Java public endpoint)

## Java source changes
None. NestJS calls the existing `POST /document/upload/public` endpoint.

## NestJS environment
```env
JAVA_DOCUMENT_API_BASE_URL=https://alchem-api.tejgroup.in/alchem-userservice
JAVA_DOCUMENT_UPLOAD_URL=https://alchem-api.tejgroup.in/alchem-userservice/document/upload/public
JAVA_DOCUMENT_API_TIMEOUT_MS=30000
JAVA_DOCUMENT_API_AUTH_MODE=public-upload
```

Do not configure or send `JAVA_DOCUMENT_API_TOKEN` for this mode.

## Behaviour and constraints
- NestJS still authenticates the user and verifies the AP payment before forwarding.
- Java public endpoint has a hard-coded 2 MB file-size limit. NestJS rejects larger files before forwarding.
- Java expects `documentRequest` as a JSON multipart part (`application/json`) and `document` as the file part.
- Java returns no document key. NestJS resolves the exact uploaded row by transaction key, document type key 143, category key 19, and unique stored filename using its existing read-only `users` database connection.
- The existing `payment_waiting_list.swift_copy_id`, AP document version, and audit flow remain in place.

## Required database permission
The DB account configured for the existing NestJS `users` datasource must have `SELECT` permission on `alchem_user_service.documents`. No write permission or schema change is required.

## Security — do before production
The Java endpoint is public at the application-authentication layer. Restrict network access to it at the reverse proxy/firewall to the NestJS server's fixed egress IP (or private network). Do not rely on CORS; CORS does not protect server-to-server endpoints. Apply request rate limits and monitor upload logs. If a reliable source-IP restriction cannot be applied, this option is not suitable for production SWIFT documents because callers may bypass NestJS and upload arbitrary documents.

## Validation
1. Confirm the Java endpoint is reachable from the NestJS host.
2. Confirm NestJS `users` datasource can SELECT from `alchem_user_service.documents`.
3. Upload a PDF/JPG/PNG of 2 MB or less.
4. Verify the matching `document_key` is written to Inventory `payment_waiting_list.swift_copy_id`.
5. Confirm AP document version and `SWIFT_COPY_UPLOADED` audit entry were created.
