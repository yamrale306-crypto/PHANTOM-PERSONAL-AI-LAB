import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set([
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Public runtime status endpoint — never exposes credentials or secrets.
  app.get('/api/status', (_req, res) => {
    const geminiConfigured = getGeminiClient() !== null;
    res.json({
      cloudAiConfigured: geminiConfigured,
      provider: 'Google Gemini (server-side)',
      defaultModel: 'gemini-helium',
      runtimeMode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
      hostBridge: 'browser-sandbox',
      nativeBridges: {
        adb: 'disconnected',
        scrcpy: 'disconnected',
        appium: 'disconnected',
        jadx: 'disconnected',
        apktool: 'disconnected',
        mobsf: 'disconnected',
        frida: 'disconnected',
        mcp: 'disconnected',
      },
      checkedAt: new Date().toISOString(),
    });
  });

  // Real server-side Cloud AI endpoint using @google/genai Interactions API.
  app.post('/api/assistant', async (req, res) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(503).json({
        error:
          'Cloud AI is not configured on this server. Set GEMINI_API_KEY in the runtime environment (Settings > Secrets) to enable live responses.',
        code: 'CLOUD_AI_NOT_CONFIGURED',
      });
      return;
    }

    const body = req.body as {
      message?: unknown;
      model?: unknown;
      systemInstruction?: unknown;
      history?: unknown;
      projectContext?: unknown;
      agentName?: unknown;
    };

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.', code: 'INVALID_REQUEST' });
      return;
    }
    if (message.length > 16000) {
      res.status(400).json({ error: 'Message exceeds 16,000 character limit.', code: 'INVALID_REQUEST' });
      return;
    }

    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-helium';
    const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : 'gemini-helium';

    const agentLabel =
      typeof body.agentName === 'string' && body.agentName.trim()
        ? body.agentName.trim()
        : 'Phantom Orchestrator';
    const projectLabel =
      typeof body.projectContext === 'string' && body.projectContext.trim()
        ? `\nActive project context: ${body.projectContext.trim()}`
        : '';
    const customInstruction =
      typeof body.systemInstruction === 'string' && body.systemInstruction.trim()
        ? `\nAgent role instructions: ${body.systemInstruction.trim()}`
        : '';

    const systemInstruction = [
      `You are ${agentLabel}, operating inside PHANTOM (Think. Plan. Execute. Verify.), a private AI Engineering, Reverse Engineering, Automation, and Cybersecurity Lab.`,
      'Respond concisely, technically, and accurately. Never claim to have executed native Fedora tools (ADB, scrcpy, JADX, Apktool, MobSF, Frida) unless real output was provided in the prompt.',
      projectLabel,
      customInstruction,
    ]
      .filter(Boolean)
      .join('\n');

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const contextLines: string[] = [];
    for (const item of rawHistory) {
      if (
        item &&
        typeof item === 'object' &&
        'role' in item &&
        'content' in item &&
        typeof (item as { content: unknown }).content === 'string'
      ) {
        const role = (item as { role: unknown }).role === 'assistant' ? 'Assistant' : 'User';
        const content = (item as { content: string }).content.slice(0, 3000);
        contextLines.push(`${role}: ${content}`);
      }
    }

    const inputPrompt =
      contextLines.length > 0
        ? `Previous conversation:\n${contextLines.join('\n\n')}\n\nUser: ${message}`
        : message;

    const startedAt = Date.now();
    try {
      const interaction = await client.interactions.create({
        model,
        input: inputPrompt,
        system_instruction: systemInstruction,
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          error: 'The cloud model returned an empty response.',
          code: 'EMPTY_RESPONSE',
        });
        return;
      }

      res.json({
        reply,
        model,
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 502;
      const safeMessage =
        status === 400 || status === 403
          ? 'The cloud AI request was rejected. Verify your API key configuration in Settings > Secrets.'
          : status === 429
            ? 'Cloud AI rate limit or quota reached for this model. Select another model or check quota in Settings > Secrets.'
            : errObj?.message || 'Unable to reach the cloud AI provider.';

      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: safeMessage,
        code: status === 429 ? 'QUOTA_EXCEEDED' : 'UPSTREAM_ERROR',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`PHANTOM server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PHANTOM server:', err);
  process.exit(1);
});
