import type { MediaStorageProvider } from "@english-learn/domain";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string;
}

/**
 * Cloudflare R2 adapter (Zero-Egress Audio Cache) skeleton.
 * Ready to attach S3-compatible signing (@aws-sdk/client-s3 or aws4fetch) in Phase 1.5+.
 */
export class CloudflareR2Adapter implements MediaStorageProvider {
  readonly name = "cloudflare-r2";

  constructor(private readonly config: R2Config) {}

  async exists(key: string): Promise<boolean> {
    const res = await fetch(`${this.config.publicBaseUrl}/${key}`, {
      method: "HEAD",
    });
    return res.ok;
  }

  async putObject(
    key: string,
    _body: Uint8Array,
    _contentType: string
  ): Promise<{ key: string; publicUrl: string }> {
    throw new Error(
      `CloudflareR2Adapter.putObject requires S3-signed credentials for bucket "${this.config.bucketName}". Key: ${key}`
    );
  }

  async getUrl(key: string): Promise<string> {
    return `${this.config.publicBaseUrl.replace(/\/$/, "")}/${key.replace(/^\//, "")}`;
  }
}
