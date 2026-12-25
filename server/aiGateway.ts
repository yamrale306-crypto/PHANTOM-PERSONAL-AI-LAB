import { GoogleGenAI } from '@google/genai';

export type CloudProviderId = 'google-gemini' | 'openai-compatible' | 'anthropic-compatible';

export interface CloudModelDescriptor {
  id: string;
  providerId: CloudProviderId;
  providerLabel: string;
  displayName: string;
  capabilities: Array<'chat' | 'code' | 'reasoning' | 'json'>;
  adapterStatus: 'live' | 'not-configured' | 'planned';
}

export interface CloudCompletionInput {
  model: string;
  prompt: string;
  systemInstruction: string;
}

export interface CloudCompletionResult {
  reply: string;
  model: string;
  providerId: CloudProviderId;
  latencyMs: number;
  timestamp: string;
}

export interface CloudProviderAdapter {
  readonly id: CloudProviderId;
  readonly label: string;
  isConfigured(): boolean;
  generateText(input: CloudCompletionInput): Promise<CloudCompletionResult>;
}

export const CLOUD_MODEL_REGISTRY: readonly CloudModelDescriptor[] = [
  {
    id: 'gemini-helium',
    providerId: 'google-gemini',
    providerLabel: 'Google Gemini',
    displayName: 'Gemini Helium',
    capabilities: ['chat', 'code', 'reasoning', 'json'],
    adapterStatus: 'live',
  },
  {
    id: 'gemini-4-hydrogen',
    providerId: 'google-gemini',
    providerLabel: 'Google Gemini',
    displayName: 'Gemini 4 Hydrogen',
    capabilities: ['chat', 'code', 'reasoning'],
    adapterStatus: 'live',
  },
  {
    id: 'gemini-3.5-flash-lite',
    providerId: 'google-gemini',
    providerLabel: 'Google Gemini',
    displayName: 'Gemini 3.5 Flash Lite',
    capabilities: ['chat', 'reasoning'],
    adapterStatus: 'live',
  },
];

export const DEFAULT_CLOUD_MODEL = 'gemini-helium';

export class ProviderNotConfiguredError extends Error {
  readonly status = 503;
  readonly code = 'CLOUD_AI_NOT_CONFIGURED';

  constructor(message: string) {
    super(message);
    this.name = 'ProviderNotConfiguredError';
  }
}

export class EmptyProviderResponseError extends Error {
  readonly status = 502;
  readonly code = 'EMPTY_RESPONSE';

  constructor() {
    super('The cloud model returned an empty response.');
    this.name = 'EmptyProviderResponseError';
  }
}

function readValidApiKey(value: string | undefined, placeholder: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed === placeholder || trimmed.length < 10) return null;
  return trimmed;
}

/**
 * Live server-side Google Gemini adapter using @google/genai Interactions API (store: false).
 */
export class GoogleGeminiAdapter implements CloudProviderAdapter {
  readonly id: CloudProviderId = 'google-gemini';
  readonly label = 'Google Gemini (server-side)';

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  private createClient(): GoogleGenAI | null {
    const apiKey = readValidApiKey(this.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY');
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  isConfigured(): boolean {
    return readValidApiKey(this.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY') !== null;
  }

  async generateText(input: CloudCompletionInput): Promise<CloudCompletionResult> {
    const client = this.createClient();
    if (!client) {
      throw new ProviderNotConfiguredError(
        'Cloud AI is not configured on this server. Set GEMINI_API_KEY in the runtime environment (Settings > Secrets) to enable live responses.',
      );
    }

    const startedAt = Date.now();
    const interaction = await client.interactions.create({
      model: input.model,
      input: input.prompt,
      system_instruction: input.systemInstruction,
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      throw new EmptyProviderResponseError();
    }

    return {
      reply,
      model: input.model,
      providerId: this.id,
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * Contract-ready OpenAI-compatible cloud provider slot.
 * Never fabricates responses or invokes local LLM inference.
 */
export class OpenAiCompatibleAdapter implements CloudProviderAdapter {
  readonly id: CloudProviderId = 'openai-compatible';
  readonly label = 'OpenAI-Compatible Cloud API (slot)';

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  isConfigured(): boolean {
    return (
      readValidApiKey(this.env.OPENAI_API_KEY, 'MY_OPENAI_API_KEY') !== null &&
      Boolean((this.env.OPENAI_BASE_URL || '').trim())
    );
  }

  async generateText(): Promise<CloudCompletionResult> {
    throw new ProviderNotConfiguredError(
      'OpenAI-compatible cloud adapter is reserved as a future integration slot and is not active in this build.',
    );
  }
}

/**
 * Contract-ready Anthropic-compatible cloud provider slot.
 * Never fabricates responses or invokes local LLM inference.
 */
export class AnthropicCompatibleAdapter implements CloudProviderAdapter {
  readonly id: CloudProviderId = 'anthropic-compatible';
  readonly label = 'Anthropic-Compatible Cloud API (slot)';

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  isConfigured(): boolean {
    return readValidApiKey(this.env.ANTHROPIC_API_KEY, 'MY_ANTHROPIC_API_KEY') !== null;
  }

  async generateText(): Promise<CloudCompletionResult> {
    throw new ProviderNotConfiguredError(
      'Anthropic-compatible cloud adapter is reserved as a future integration slot and is not active in this build.',
    );
  }
}

export class CloudAiGatewayService {
  private readonly adapters: Map<CloudProviderId, CloudProviderAdapter>;
  private readonly models: Map<string, CloudModelDescriptor>;

  constructor(
    adapters: CloudProviderAdapter[],
    registry: readonly CloudModelDescriptor[] = CLOUD_MODEL_REGISTRY,
  ) {
    this.adapters = new Map(adapters.map((a) => [a.id, a]));
    this.models = new Map(registry.map((m) => [m.id, m]));
  }

  getAllowedModelIds(): Set<string> {
    return new Set(this.models.keys());
  }

  getModelDescriptor(modelId: string): CloudModelDescriptor | undefined {
    return this.models.get(modelId);
  }

  isPrimaryConfigured(): boolean {
    const gemini = this.adapters.get('google-gemini');
    return gemini ? gemini.isConfigured() : false;
  }

  getProviderSummary(): Array<{
    id: CloudProviderId;
    label: string;
    configured: boolean;
    liveImplemented: boolean;
  }> {
    return [...this.adapters.values()].map((adapter) => ({
      id: adapter.id,
      label: adapter.label,
      configured: adapter.isConfigured(),
      liveImplemented: adapter.id === 'google-gemini',
    }));
  }

  getAvailableModels(): Array<CloudModelDescriptor & { configured: boolean }> {
    return [...this.models.values()].map((desc) => ({
      ...desc,
      configured: this.adapters.get(desc.providerId)?.isConfigured() ?? false,
    }));
  }

  async complete(input: CloudCompletionInput): Promise<CloudCompletionResult> {
    const descriptor = this.models.get(input.model);
    if (!descriptor) {
      const err = new Error('Requested model is not registered in the cloud AI gateway.');
      (err as { status?: number }).status = 400;
      throw err;
    }
    const adapter = this.adapters.get(descriptor.providerId);
    if (!adapter) {
      throw new ProviderNotConfiguredError(`No cloud adapter registered for provider "${descriptor.providerId}".`);
    }
    return adapter.generateText(input);
  }
}

export function createDefaultCloudAiGateway(env: NodeJS.ProcessEnv = process.env): CloudAiGatewayService {
  return new CloudAiGatewayService([
    new GoogleGeminiAdapter(env),
    new OpenAiCompatibleAdapter(env),
    new AnthropicCompatibleAdapter(env),
  ]);
}
