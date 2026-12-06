import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Binary } from "mongodb";

// ---------------------------------------------------------------------------
// Almacenamiento de documentos (prospectos, reportes, constancias fiscales).
//
// Con S3_BUCKET configurado: S3 o cualquier compatible. En desarrollo,
// RustFS en Docker (S3_ENDPOINT=http://localhost:9000, consola en :9001),
// como pide el enunciado; en la demo, el bucket que se configure.
//
// Sin S3_BUCKET (tests y una demo sin bucket): los archivos van a una
// colección de MongoDB. El resto de la app no se entera: siempre llama a
// putObject / getObject.
// ---------------------------------------------------------------------------

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

export function s3Config(env: Record<string, string | undefined> = process.env) {
  if (!env.S3_BUCKET) return null;
  return {
    bucket: env.S3_BUCKET,
    region: env.S3_REGION || "us-east-1",
    endpoint: env.S3_ENDPOINT || undefined,
    // RustFS y MinIO usan rutas (http://host/bucket/clave), no subdominios.
    forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } : undefined,
  };
}

let client: S3Client | undefined;

function s3() {
  const config = s3Config();
  if (!config) return null;
  client ??= new S3Client({ region: config.region, endpoint: config.endpoint, forcePathStyle: config.forcePathStyle, credentials: config.credentials });
  return { client, bucket: config.bucket };
}

export function storageKind(): "s3" | "mongodb" {
  return s3Config() ? "s3" : "mongodb";
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const target = s3();
  if (target) {
    const put = () => target.client.send(new PutObjectCommand({ Bucket: target.bucket, Key: key, Body: body, ContentType: contentType }));
    try {
      await put();
    } catch (error) {
      // En desarrollo (RustFS recién levantado) el bucket todavía no existe: se crea y se reintenta.
      if ((error as { name?: string }).name !== "NoSuchBucket") throw error;
      await target.client.send(new CreateBucketCommand({ Bucket: target.bucket }));
      await put();
    }
    return;
  }
  const { collections } = await import("./db");
  const { files } = await collections();
  await files.updateOne({ key }, { $set: { key, data: new Binary(body), contentType, createdAt: new Date() } }, { upsert: true });
}

export async function getObject(key: string): Promise<StoredObject | null> {
  const target = s3();
  if (target) {
    try {
      const res = await target.client.send(new GetObjectCommand({ Bucket: target.bucket, Key: key }));
      const bytes = await res.Body!.transformToByteArray();
      return { body: Buffer.from(bytes), contentType: res.ContentType || "application/octet-stream" };
    } catch (error) {
      if ((error as { name?: string }).name === "NoSuchKey") return null;
      throw error;
    }
  }
  const { collections } = await import("./db");
  const { files } = await collections();
  const doc = await files.findOne({ key });
  return doc ? { body: Buffer.from(doc.data.buffer), contentType: doc.contentType } : null;
}

export async function deleteObject(key: string): Promise<void> {
  const target = s3();
  if (target) {
    await target.client.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: key }));
    return;
  }
  const { collections } = await import("./db");
  const { files } = await collections();
  await files.deleteOne({ key });
}
