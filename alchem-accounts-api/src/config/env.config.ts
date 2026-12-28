import { registerAs } from '@nestjs/config';

export default registerAs('env', () => ({
  nodeEnv: process.env.NODE_ENV || 'development',

  appName: process.env.APP_NAME || 'Alchem Accounts',

  appVersion: process.env.APP_VERSION || '1.0.0',

  port: Number(process.env.PORT || 3232),

  apiPrefix: process.env.API_PREFIX || 'api/v1',

  userServiceUrl: process.env.USER_SERVICE_URL,

  jwtSecret: process.env.JWT_SECRET,

  requestTimeout: Number(process.env.REQUEST_TIMEOUT || 10000),

  // Documents
  userDbName: process.env.USER_DB_NAME || 'alchem_user_service',
  tomcatDocumentBaseUrl:
    process.env.TOMCAT_DOCUMENT_BASE_URL ||
    'http://alchem.tejgroup.in:8085/uploads/alchem',

  // Java/Tomcat central document service used by AP SWIFT uploads.
  javaDocumentApiBaseUrl: process.env.JAVA_DOCUMENT_API_BASE_URL,
  javaDocumentUploadUrl: process.env.JAVA_DOCUMENT_UPLOAD_URL,
  javaDocumentApiToken: process.env.JAVA_DOCUMENT_API_TOKEN,
  javaDocumentApiAuthMode: process.env.JAVA_DOCUMENT_API_AUTH_MODE || 'public-upload',
  javaDocumentApiTimeoutMs: Number(process.env.JAVA_DOCUMENT_API_TIMEOUT_MS || 30000),
}));