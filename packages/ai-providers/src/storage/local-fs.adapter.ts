import type { MediaStorageProvider } from "@english-learn/domain";

export class LocalFSStorageAdapter implements MediaStorageProvider {
  readonly name = "local-fs";
  private readonly memory = new Map<string, { body: Uint8Array; contentType: string }>();

  constructor(private readonly publicBasePath = "/audio/samples") {}

  async exists(key: string): Promise<boolean> {
    return this.memory.has(key);
  }

  async putObject(
    key: string,
    body: Uint8Array,
    contentType: string
  ): Promise<{ key: string; publicUrl: string }> {
    this.memory.set(key, { body, contentType });
    return { key, publicUrl: `${this.publicBasePath}/${key}` };
  }

  async getUrl(key: string): Promise<string> {
    return `${this.publicBasePath}/${key}`;
  }
}
