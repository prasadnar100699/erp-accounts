# SWIFT Tomcat authentication update

## What changed

- Added `JAVA_DOCUMENT_API_AUTH_MODE` with four supported values:
  - `forward-user` (default): forwards the authenticated user's incoming `Authorization` header.
  - `service-bearer`: sends `Authorization: Bearer <JAVA_DOCUMENT_API_TOKEN>`.
  - `api-key`: sends `X-Internal-Api-Key: <JAVA_DOCUMENT_API_TOKEN>`.
  - `none`: sends no authentication header; use only if Java explicitly permits the endpoint without authentication.
- The selected authentication headers are used for both `/document/upload-doc` and `/document/get/{transactionKey}`.
- 401/403 logs identify the selected mode without logging credentials.
- No database schema changes and no frontend changes are required. The existing frontend Axios interceptor already attaches the user's bearer token to the Accounts API request.

## Required environment configuration

Keep the existing base URL and add one auth mode:

```env
JAVA_DOCUMENT_API_BASE_URL=https://alchem-api.tejgroup.in/alchem-userservice
JAVA_DOCUMENT_API_TIMEOUT_MS=30000
JAVA_DOCUMENT_API_AUTH_MODE=forward-user
JAVA_DOCUMENT_API_TOKEN=
```

The current Java response is 401 even when reached from curl without a token. This update makes authentication configurable, but it cannot invent a credential accepted by Java. `forward-user` will continue to return 401 if the Accounts JWT is not accepted by the Java service. In that case, inspect Java Spring Security/JWT configuration and choose `service-bearer` or `api-key` only if Java is configured to validate that credential/header.

Do not use `none` as a workaround on a production document endpoint.

## Deploy

1. Replace the three changed source files in the Accounts API project with the matching files in this archive.
2. Set `JAVA_DOCUMENT_API_AUTH_MODE` according to the Java security implementation.
3. If using `service-bearer` or `api-key`, set `JAVA_DOCUMENT_API_TOKEN` to a valid credential issued/configured for this integration. Never commit it.
4. Build and restart the Accounts API process, making sure the environment is loaded by the actual running process.
5. Upload one test SWIFT file and inspect the NestJS log. It will report `authMode=...` but never print the token.

## Important limitation

The uploaded project does not include the Java Spring Security configuration or Java JWT filter. Therefore this update supports the common authentication modes but does not change Java authorization policy. A final guaranteed fix requires matching one mode to the Java server's actual configured authentication mechanism.
