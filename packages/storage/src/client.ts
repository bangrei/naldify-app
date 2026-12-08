import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { deployObjectKey, deployPrefix } from "./keys.js";

export interface StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

export function createS3Client(config: StorageConfig): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle ?? true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export class ArtifactStore {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
  }

  async putBytes(
    key: string,
    body: Buffer | Uint8Array | string,
    contentType?: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async putFile(key: string, filePath: string, contentType?: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: createReadStream(filePath),
        ContentType: contentType,
      }),
    );
  }

  async getObject(
    key: string,
  ): Promise<{ body: Buffer; contentType?: string } | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const bytes = await res.Body?.transformToByteArray();
      if (!bytes) return null;
      return {
        body: Buffer.from(bytes),
        contentType: res.ContentType,
      };
    } catch {
      return null;
    }
  }

  async listPrefix(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const res = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (obj.Key) keys.push(obj.Key);
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return keys;
  }

  async deletePrefix(prefix: string): Promise<number> {
    const keys = await this.listPrefix(prefix);
    let deleted = 0;
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      if (chunk.length === 0) continue;
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: {
            Objects: chunk.map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
      deleted += chunk.length;
    }
    return deleted;
  }

  async deleteDeploy(siteId: string, deployId: string): Promise<number> {
    return this.deletePrefix(deployPrefix(siteId, deployId));
  }

  /**
   * Upload a local directory under sites/{siteId}/deploys/{deployId}/files/
   * Returns list of relative paths uploaded and total bytes.
   */
  async uploadPublishDir(
    siteId: string,
    deployId: string,
    publishDir: string,
    maxBytes: number,
  ): Promise<{ files: string[]; bytes: number }> {
    const files: string[] = [];
    let bytes = 0;

    async function walk(dir: string, relBase: string): Promise<string[]> {
      const entries = await readdir(dir, { withFileTypes: true });
      const out: string[] = [];
      for (const entry of entries) {
        const abs = path.join(dir, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          out.push(...(await walk(abs, rel)));
        } else if (entry.isFile()) {
          out.push(rel);
        }
      }
      return out;
    }

    const relativeFiles = await walk(publishDir, "");
    for (const rel of relativeFiles) {
      const abs = path.join(publishDir, rel);
      const st = await stat(abs);
      bytes += st.size;
      if (bytes > maxBytes) {
        throw new Error(
          `artifact_too_large: ${bytes} bytes exceeds limit ${maxBytes}`,
        );
      }
      const key = deployObjectKey(siteId, deployId, `files/${rel}`);
      await this.putFile(key, abs, guessContentType(rel));
      files.push(rel);
    }
    return { files, bytes };
  }
}

function guessContentType(filePath: string): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
  };
  return map[ext];
}

export function storageConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): StorageConfig {
  return {
    endpoint: env.S3_ENDPOINT ?? "http://127.0.0.1:9000",
    region: env.S3_REGION ?? "us-east-1",
    bucket: env.S3_BUCKET ?? "naldify-artifacts",
    accessKeyId: env.S3_ACCESS_KEY_ID ?? "naldify",
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "naldifysecret",
    forcePathStyle: env.S3_FORCE_PATH_STYLE !== "false",
  };
}

export function createArtifactStoreFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ArtifactStore {
  const config = storageConfigFromEnv(env);
  return new ArtifactStore(createS3Client(config), config.bucket);
}
