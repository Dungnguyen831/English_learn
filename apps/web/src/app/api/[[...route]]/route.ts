import { Hono } from "hono";
import { createProviders } from "@english-learn/ai-providers";
import { ClipFilterQuerySchema } from "@english-learn/contracts";
import { MOCK_MEDIA_CLIPS } from "@english-learn/db/seed";

export const runtime = "nodejs";

const app = new Hono().basePath("/api");

app.get("/v1/health", (c) => {
  const providers = createProviders(process.env);
  return c.json({
    status: "ok",
    phase: "phase-1-dogfooding",
    providers: {
      stt: providers.stt.name,
      llm: providers.llm.name,
      tts: providers.tts.name,
      storage: providers.storage.name,
    },
    timestamp: new Date().toISOString(),
  });
});

app.get("/v1/clips", (c) => {
  const parsed = ClipFilterQuerySchema.safeParse({
    cefr: c.req.query("cefr") || undefined,
    accent: c.req.query("accent") || undefined,
    tag: c.req.query("tag") || undefined,
    q: c.req.query("q") || undefined,
  });

  if (!parsed.success) {
    return c.json({ error: "Invalid filter query", issues: parsed.error.issues }, 400);
  }

  const { cefr, accent, tag, q } = parsed.data;
  const queryLower = q?.trim().toLowerCase();

  const filtered = MOCK_MEDIA_CLIPS.filter((clip) => {
    if (cefr && clip.difficultyCefr !== cefr) return false;
    if (accent && clip.accent !== accent) return false;
    if (tag && !clip.tags.includes(tag)) return false;
    if (queryLower) {
      const hay = `${clip.title} ${clip.sourceName} ${clip.transcript.fullText} ${clip.transcript.viMeaning}`.toLowerCase();
      if (!hay.includes(queryLower)) return false;
    }
    return true;
  });

  return c.json({ items: filtered, total: filtered.length });
});

app.get("/v1/clips/:slug", (c) => {
  const slug = c.req.param("slug");
  const clip = MOCK_MEDIA_CLIPS.find((item) => item.slug === slug);
  if (!clip) {
    return c.json({ error: "Clip not found" }, 404);
  }
  return c.json({ item: clip });
});

app.post("/v1/stt/transcribe", async (c) => {
  const providers = createProviders(process.env);
  if (providers.stt.name === "mock-stt") {
    return c.json(
      {
        error: "Server STT provider is not configured",
        provider: providers.stt.name,
      },
      501
    );
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: "Expected multipart/form-data payload" }, 400);
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return c.json({ error: "Missing audio file" }, 400);
  }

  if (audio.size > 10 * 1024 * 1024) {
    return c.json({ error: "Audio file too large (max 10 MB)" }, 413);
  }

  const promptRaw = form.get("prompt");
  const prompt = typeof promptRaw === "string" ? promptRaw.slice(0, 300) : undefined;
  const audioBuffer = new Uint8Array(await audio.arrayBuffer());

  try {
    const result = await providers.stt.transcribe({
      audio: audioBuffer,
      mimeType: audio.type || "audio/webm",
      language: "en",
      promptHint: prompt,
    });
    return c.json({
      text: result.text,
      durationMs: result.durationMs,
      provider: providers.stt.name,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "STT transcription failed";
    return c.json({ error: message }, 502);
  }
});

export function GET(request: Request) {
  return app.fetch(request);
}

export function POST(request: Request) {
  return app.fetch(request);
}
