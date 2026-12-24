const {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

let client;

function getConfig() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME } = process.env;
  const missing = Object.entries({
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME,
  }).filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) {
    throw new Error(`Missing R2 configuration: ${missing.join(', ')}`);
  }

  return {
    bucket: R2_BUCKET_NAME,
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
  };
}

function getClient(config) {
  if (!client) {
    client = new S3Client({
      endpoint: config.endpoint,
      region: 'auto',
      credentials: config.credentials,
    });
  }
  return client;
}

async function uploadPdf({ key, body, contentType }) {
  const config = getConfig();
  await getClient(config).send(new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));
}

async function deleteObject(key) {
  const config = getConfig();
  await getClient(config).send(new DeleteObjectCommand({
    Bucket: config.bucket,
    Key: key,
  }));
}

async function createDownloadUrl(key, expiresIn = 900, { download = false } = {}) {
  const config = getConfig();
  return getSignedUrl(
    getClient(config),
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ...(download ? { ResponseContentDisposition: 'attachment' } : {}),
    }),
    { expiresIn },
  );
}

async function downloadObject(key) {
  const config = getConfig();
  const response = await getClient(config).send(new GetObjectCommand({
    Bucket: config.bucket,
    Key: key,
  }));
  if (!response.Body) {
    throw new Error('R2 object response did not contain a body');
  }

  return Buffer.from(await response.Body.transformToByteArray());
}

module.exports = { uploadPdf, deleteObject, createDownloadUrl, downloadObject };
