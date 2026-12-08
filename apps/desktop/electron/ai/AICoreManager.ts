import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { app } from 'electron';
import type {
  AICoreHealth,
  AIMode,
  AISearchRequestInput,
  AISearchResponse,
  AppSettings,
  AssistantAnalyzeResponse,
  AssistantTaskType,
  AutopilotStepState,
  AutopilotToolName,
  IntelligenceCommandResult,
  IntelligenceIntent,
  LiveMessage,
  OllamaModelsResult,
  OllamaStatus,
  ProviderPreference,
  ResearchAction,
  ResearchCitation,
  ResearchComparisonRow,
  ResearchRunRecord,
  ResearchSourceRecord,
  SelectedPageContext,
  VoicePipelineStatus,
  VoiceSynthesizeResult,
  VoiceTranscribeResult
} from '@octa/shared-types';

async function findFreeLoopbackPort(preferredPort = 47831): Promise<number> {
  const tryPort = (port: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const server = net.createServer();
      server.unref();
      server.on('error', reject);
      server.listen(port, '127.0.0.1', () => {
        const address = server.address();
        const boundPort = typeof address === 'object' && address ? address.port : port;
        server.close(() => resolve(boundPort));
      });
    });

  try {
    return await tryPort(preferredPort);
  } catch {
    return await tryPort(0);
  }
}

export class AICoreManager {
  private proc: ChildProcess | null = null;
  private port = 47831;
  private readonly launchToken: string;
  private readonly serviceDir: string;
  private lastStartError: string | null = null;
  private activeChatControllers = new Map<string, AbortController>();

  constructor(repoRoot: string) {
    // Cryptographically random per-launch token passed via environment variable only.
    this.launchToken = crypto.randomBytes(32).toString('hex');
    const packagedDir = app.isPackaged
      ? path.join(process.resourcesPath, 'ai-core')
      : null;
    this.serviceDir =
      packagedDir && fs.existsSync(path.join(packagedDir, 'app', 'main.py'))
        ? packagedDir
        : path.join(repoRoot, 'services', 'ai-core');
  }

  private resolvePythonBinary(): string {
    const venvWin = path.join(this.serviceDir, '.venv', 'Scripts', 'python.exe');
    if (fs.existsSync(venvWin)) return venvWin;

    const venvPosix3 = path.join(this.serviceDir, '.venv', 'bin', 'python3');
    if (fs.existsSync(venvPosix3)) return venvPosix3;

    const venvPosix = path.join(this.serviceDir, '.venv', 'bin', 'python');
    if (fs.existsSync(venvPosix)) return venvPosix;

    return process.platform === 'win32' ? 'python' : 'python3';
  }

  async start(aiMode: AIMode, ollamaEndpoint: string): Promise<void> {
    if (this.proc && !this.proc.killed) {
      return;
    }

    if (!fs.existsSync(path.join(this.serviceDir, 'app', 'main.py'))) {
      this.lastStartError = 'ai-core service directory not found.';
      return;
    }

    this.port = await findFreeLoopbackPort(47831);
    const pythonBin = this.resolvePythonBinary();

    this.proc = spawn(
      pythonBin,
      ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(this.port)],
      {
        cwd: this.serviceDir,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        env: {
          ...process.env,
          OCTA_CORE_TOKEN: this.launchToken,
          OCTA_CORE_PORT: String(this.port),
          OCTA_AI_MODE: aiMode,
          OCTA_OLLAMA_ENDPOINT: ollamaEndpoint
        }
      }
    );

    this.lastStartError = null;

    this.proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text.toLowerCase().includes('error') || text.toLowerCase().includes('traceback')) {
        this.lastStartError = text.slice(0, 300);
      }
    });

    this.proc.on('error', (err) => {
      this.lastStartError = err.message;
      this.proc = null;
    });

    this.proc.on('exit', () => {
      this.proc = null;
    });
  }

  async checkHealth(
    aiMode: AIMode,
    checkOllama = false,
    ollamaEndpoint?: string
  ): Promise<AICoreHealth> {
    const endpointQuery = ollamaEndpoint
      ? `&ollama_endpoint=${encodeURIComponent(ollamaEndpoint)}`
      : '';
    const url = `http://127.0.0.1:${this.port}/api/v1/health?check_ollama=${
      checkOllama ? 'true' : 'false'
    }${endpointQuery}`;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const response = await fetch(url, {
        headers: {
          'X-OCTA-Token': this.launchToken
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return {
          reachable: false,
          status: 'unavailable',
          service: 'octa-ai-core',
          version: '0.0.1',
          bindHost: '127.0.0.1',
          port: this.port,
          authenticated: false,
          aiMode,
          ollamaReachable: false,
          ollamaModels: [],
          checkedAt: new Date().toISOString(),
          error: `HTTP ${response.status}`
        };
      }

      const data = (await response.json()) as {
        status: 'ok';
        service: string;
        version: string;
        bind_host: string;
        port: number;
        authenticated: boolean;
        ai_mode: AIMode;
        ollama_reachable: boolean;
        ollama_models: string[];
      };

      return {
        reachable: true,
        status: data.status,
        service: data.service,
        version: data.version,
        bindHost: data.bind_host,
        port: data.port,
        authenticated: data.authenticated,
        aiMode: data.ai_mode ?? aiMode,
        ollamaReachable: data.ollama_reachable,
        ollamaModels: data.ollama_models ?? [],
        checkedAt: new Date().toISOString()
      };
    } catch (err) {
      return {
        reachable: false,
        status: 'unavailable',
        service: 'octa-ai-core',
        version: '0.0.1',
        bindHost: '127.0.0.1',
        port: this.port,
        authenticated: false,
        aiMode,
        ollamaReachable: false,
        ollamaModels: [],
        checkedAt: new Date().toISOString(),
        error: this.lastStartError ?? (err instanceof Error ? err.message : 'Service unreachable')
      };
    }
  }

  async runAISearch(
    input: AISearchRequestInput,
    settings: AppSettings
  ): Promise<AISearchResponse> {
    const url = `http://127.0.0.1:${this.port}/api/v1/search`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          query: input.query,
          search_provider: settings.searchProvider,
          ai_mode: settings.aiMode,
          ollama_endpoint: settings.ollamaEndpoint,
          model: settings.preferredLocalModel,
          max_sources: input.maxSources ?? 5,
          cloud_authorized: Boolean(input.cloudAuthorized),
          use_demo_fallback: input.useDemoFallback ?? true
        }),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        query: string;
        normalized_query: string;
        intent: string;
        results: Array<{
          index: number;
          title: string;
          url: string;
          snippet: string;
          domain: string;
          score: number;
          is_demo: boolean;
        }>;
        extracted_sources: Array<{
          index: number;
          title: string;
          url: string;
          domain: string;
          excerpt: string;
          key_sentences: string[];
          fetch_status: 'extracted' | 'snippet-only' | 'failed' | 'demo';
          is_demo: boolean;
        }>;
        claims: Array<{
          text: string;
          claim_type: 'source-grounded' | 'synthesis' | 'uncertainty';
          citation_indices: number[];
          verified: boolean;
          supporting_quote?: string | null;
        }>;
        summary_markdown: string;
        uncertainty_note?: string | null;
        disclosure: {
          ai_mode: AIMode;
          ai_provider_used: string;
          inference_location: 'local' | 'cloud' | 'extractive-local' | 'none';
          search_provider_used: string;
          search_contacted_external: boolean;
          demo_mode: boolean;
          warnings: string[];
        };
        latency_ms: number;
      };

      return {
        query: raw.query,
        normalizedQuery: raw.normalized_query,
        intent: raw.intent,
        results: raw.results.map((r) => ({
          index: r.index,
          title: r.title,
          url: r.url,
          snippet: r.snippet,
          domain: r.domain,
          score: r.score,
          isDemo: r.is_demo
        })),
        extractedSources: raw.extracted_sources.map((s) => ({
          index: s.index,
          title: s.title,
          url: s.url,
          domain: s.domain,
          excerpt: s.excerpt,
          keySentences: s.key_sentences,
          fetchStatus: s.fetch_status,
          isDemo: s.is_demo
        })),
        claims: raw.claims.map((c) => ({
          text: c.text,
          claimType: c.claim_type,
          citationIndices: c.citation_indices,
          verified: c.verified,
          supportingQuote: c.supporting_quote ?? null
        })),
        summaryMarkdown: raw.summary_markdown,
        uncertaintyNote: raw.uncertainty_note ?? null,
        disclosure: {
          aiMode: raw.disclosure.ai_mode,
          aiProviderUsed: raw.disclosure.ai_provider_used,
          inferenceLocation: raw.disclosure.inference_location,
          searchProviderUsed: raw.disclosure.search_provider_used,
          searchContactedExternal: raw.disclosure.search_contacted_external,
          demoMode: raw.disclosure.demo_mode,
          warnings: raw.disclosure.warnings
        },
        latencyMs: raw.latency_ms
      };
    } catch (err) {
      clearTimeout(timeout);
      const reason = err instanceof Error ? err.message : 'AI Core service unreachable';
      return {
        query: input.query,
        normalizedQuery: input.query.trim(),
        intent: 'research',
        results: [],
        extractedSources: [],
        claims: [
          {
            text: `AI Core search service is currently unavailable (${reason}). You can still browse or search directly via the address bar.`,
            claimType: 'uncertainty',
            citationIndices: [],
            verified: true,
            supportingQuote: null
          }
        ],
        summaryMarkdown: '',
        uncertaintyNote: reason,
        disclosure: {
          aiMode: settings.aiMode,
          aiProviderUsed: 'Unavailable',
          inferenceLocation: 'none',
          searchProviderUsed: 'Not contacted',
          searchContactedExternal: false,
          demoMode: false,
          warnings: [reason]
        },
        latencyMs: 0
      };
    }
  }

  async runAssistant(params: {
    prompt: string;
    task: AssistantTaskType;
    providerPreference: ProviderPreference;
    selectedPages: SelectedPageContext[];
    cloudAuthorized: boolean;
    cloudApiKey: string | null;
    settings: AppSettings;
  }): Promise<AssistantAnalyzeResponse> {
    const url = `http://127.0.0.1:${this.port}/api/v1/assistant`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 28000);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          prompt: params.prompt,
          task: params.task,
          ai_mode: params.settings.aiMode,
          provider_preference: params.providerPreference,
          ollama_endpoint: params.settings.ollamaEndpoint,
          local_model: params.settings.preferredLocalModel,
          cloud_endpoint: params.settings.cloudEndpoint,
          cloud_model: params.settings.cloudModel,
          cloud_api_key: params.cloudAuthorized ? params.cloudApiKey : null,
          cloud_authorized: params.cloudAuthorized,
          selected_pages: params.selectedPages.map((p) => ({
            tab_id: p.tabId,
            title: p.title,
            url: p.url,
            text: p.text
          }))
        }),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        answer: string;
        claims: Array<{
          text: string;
          claim_type: 'source-grounded' | 'synthesis' | 'uncertainty';
          citation_indices: number[];
          verified: boolean;
          supporting_quote?: string | null;
        }>;
        provider_used: string;
        inference_location: 'local' | 'cloud' | 'extractive-local' | 'none';
        model_used: string;
        pages_processed: string[];
        fallback_used: boolean;
        fallback_reason?: string | null;
        requires_user_decision: boolean;
        warnings: string[];
        latency_ms: number;
      };

      return {
        answer: raw.answer,
        claims: raw.claims.map((c) => ({
          text: c.text,
          claimType: c.claim_type,
          citationIndices: c.citation_indices,
          verified: c.verified,
          supportingQuote: c.supporting_quote ?? null
        })),
        providerUsed: raw.provider_used,
        inferenceLocation: raw.inference_location,
        modelUsed: raw.model_used,
        pagesProcessed: raw.pages_processed,
        fallbackUsed: raw.fallback_used,
        fallbackReason: raw.fallback_reason ?? null,
        requiresUserDecision: raw.requires_user_decision,
        warnings: raw.warnings,
        latencyMs: raw.latency_ms
      };
    } catch (err) {
      clearTimeout(timeout);
      const reason = err instanceof Error ? err.message : 'AI Core service unreachable';
      return {
        answer: `AI Core Assistant is unavailable (${reason}).`,
        claims: [],
        providerUsed: 'Unavailable',
        inferenceLocation: 'none',
        modelUsed: params.settings.preferredLocalModel,
        pagesProcessed: [],
        fallbackUsed: false,
        fallbackReason: reason,
        requiresUserDecision: true,
        warnings: [reason],
        latencyMs: 0
      };
    }
  }

  async listOllamaModels(endpoint: string): Promise<OllamaModelsResult> {
    const url = `http://127.0.0.1:${this.port}/api/v1/ollama/models?endpoint=${encodeURIComponent(
      endpoint
    )}`;
    try {
      const response = await fetch(url, {
        headers: { 'X-OCTA-Token': this.launchToken }
      });
      if (!response.ok) {
        return { reachable: false, endpoint, models: [] };
      }
      return (await response.json()) as OllamaModelsResult;
    } catch {
      return { reachable: false, endpoint, models: [] };
    }
  }

  async runResearchAnalysis(params: {
    sessionTitle: string;
    action: ResearchAction;
    prompt: string;
    providerPreference: ProviderPreference;
    sources: ResearchSourceRecord[];
    cloudAuthorized: boolean;
    cloudApiKey: string | null;
    settings: AppSettings;
  }): Promise<Omit<ResearchRunRecord, 'id' | 'createdAt'>> {
    const url = `http://127.0.0.1:${this.port}/api/v1/research/analyze`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          session_title: params.sessionTitle,
          action: params.action,
          prompt: params.prompt,
          ai_mode: params.settings.aiMode,
          provider_preference: params.providerPreference,
          ollama_endpoint: params.settings.ollamaEndpoint,
          local_model: params.settings.preferredLocalModel,
          cloud_endpoint: params.settings.cloudEndpoint,
          cloud_model: params.settings.cloudModel,
          cloud_api_key: params.cloudAuthorized ? params.cloudApiKey : null,
          cloud_authorized: params.cloudAuthorized,
          sources: params.sources.map((s) => ({
            source_id: s.id,
            tab_id: s.tabId ?? null,
            title: s.title,
            url: s.url,
            text: s.text,
            excluded: s.excluded
          }))
        }),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        answer: string;
        claims: Array<{
          text: string;
          claim_type: 'source-grounded' | 'synthesis' | 'uncertainty';
          citation_indices: number[];
          verified: boolean;
          supporting_quote?: string | null;
        }>;
        comparison_matrix: Array<{
          topic: string;
          agreement: string;
          differences: string;
          citation_indices: number[];
        }>;
        citations: Array<{
          index: number;
          title: string;
          url: string;
          excerpt: string;
          supporting_claims_count: number;
        }>;
        provider_used: string;
        inference_location: 'local' | 'cloud' | 'extractive-local' | 'none';
        sources_processed: string[];
        fallback_used: boolean;
        fallback_reason?: string | null;
        requires_user_decision: boolean;
        warnings: string[];
        latency_ms: number;
      };

      const comparisonMatrix: ResearchComparisonRow[] = raw.comparison_matrix.map((row) => ({
        topic: row.topic,
        agreement: row.agreement,
        differences: row.differences,
        citationIndices: row.citation_indices
      }));

      const citations: ResearchCitation[] = raw.citations.map((cit) => ({
        index: cit.index,
        title: cit.title,
        url: cit.url,
        excerpt: cit.excerpt,
        supportingClaimsCount: cit.supporting_claims_count
      }));

      return {
        action: params.action,
        prompt: params.prompt,
        answer: raw.answer,
        claims: raw.claims.map((c) => ({
          text: c.text,
          claimType: c.claim_type,
          citationIndices: c.citation_indices,
          verified: c.verified,
          supportingQuote: c.supporting_quote ?? null
        })),
        comparisonMatrix,
        citations,
        providerUsed: raw.provider_used,
        inferenceLocation: raw.inference_location,
        sourcesProcessed: raw.sources_processed,
        fallbackUsed: raw.fallback_used,
        fallbackReason: raw.fallback_reason ?? null,
        requiresUserDecision: raw.requires_user_decision,
        warnings: raw.warnings,
        latencyMs: raw.latency_ms
      };
    } catch (err) {
      clearTimeout(timeout);
      const reason = err instanceof Error ? err.message : 'AI Core service unreachable';
      return {
        action: params.action,
        prompt: params.prompt,
        answer: `Research analysis unavailable (${reason}).`,
        claims: [],
        comparisonMatrix: [],
        citations: [],
        providerUsed: 'Unavailable',
        inferenceLocation: 'none',
        sourcesProcessed: [],
        fallbackUsed: false,
        fallbackReason: reason,
        requiresUserDecision: true,
        warnings: [reason],
        latencyMs: 0
      };
    }
  }

  async sendLiveChat(params: {
    conversationId: string;
    message: string;
    history: LiveMessage[];
    selectedPages: SelectedPageContext[];
    settings: AppSettings;
  }): Promise<{
    reply: string;
    modelUsed: string;
    ollamaReachable: boolean;
    modelAvailable: boolean;
    inferenceLocation: 'local' | 'extractive-local' | 'none';
    pagesProcessed: string[];
    fallbackUsed: boolean;
    fallbackReason?: string | null;
    aborted?: boolean;
  }> {
    this.stopLiveChat(params.conversationId);
    const controller = new AbortController();
    this.activeChatControllers.set(params.conversationId, controller);
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(`http://127.0.0.1:${this.port}/api/v1/live/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          conversation_id: params.conversationId,
          message: params.message,
          history: params.history.map((m) => ({ role: m.role, content: m.content })),
          ai_mode: params.settings.aiMode,
          ollama_endpoint: params.settings.ollamaEndpoint,
          model: params.settings.preferredLocalModel,
          max_context_chars: params.settings.maxContextChars ?? 6000,
          selected_pages: params.selectedPages.map((p) => ({
            tab_id: p.tabId,
            title: p.title,
            url: p.url,
            text: p.text
          }))
        }),
        signal: controller.signal
      });

      clearTimeout(timeout);
      this.activeChatControllers.delete(params.conversationId);

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        reply: string;
        model_used: string;
        ollama_reachable: boolean;
        model_available: boolean;
        inference_location: 'local' | 'extractive-local' | 'none';
        pages_processed: string[];
        fallback_used: boolean;
        fallback_reason?: string | null;
      };

      return {
        reply: raw.reply,
        modelUsed: raw.model_used,
        ollamaReachable: raw.ollama_reachable,
        modelAvailable: raw.model_available,
        inferenceLocation: raw.inference_location,
        pagesProcessed: raw.pages_processed,
        fallbackUsed: raw.fallback_used,
        fallbackReason: raw.fallback_reason ?? null
      };
    } catch (err) {
      clearTimeout(timeout);
      this.activeChatControllers.delete(params.conversationId);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        return {
          reply: 'Response generation stopped by user.',
          modelUsed: params.settings.preferredLocalModel,
          ollamaReachable: false,
          modelAvailable: false,
          inferenceLocation: 'none',
          pagesProcessed: [],
          fallbackUsed: false,
          aborted: true
        };
      }
      const reason = err instanceof Error ? err.message : 'AI Core unreachable';
      return {
        reply: `OCTA Live could not reach AI Core (${reason}). Browser navigation remains unaffected.`,
        modelUsed: params.settings.preferredLocalModel,
        ollamaReachable: false,
        modelAvailable: false,
        inferenceLocation: 'none',
        pagesProcessed: [],
        fallbackUsed: true,
        fallbackReason: reason
      };
    }
  }

  stopLiveChat(conversationId: string): boolean {
    const controller = this.activeChatControllers.get(conversationId);
    if (!controller) return false;
    controller.abort();
    this.activeChatControllers.delete(conversationId);
    return true;
  }

  async getOllamaStatus(endpoint: string, model: string): Promise<OllamaStatus> {
    const url = `http://127.0.0.1:${this.port}/api/v1/ollama/status?endpoint=${encodeURIComponent(
      endpoint
    )}&model=${encodeURIComponent(model)}`;
    try {
      const response = await fetch(url, {
        headers: { 'X-OCTA-Token': this.launchToken }
      });
      if (!response.ok) {
        return {
          ollamaReachable: false,
          endpoint,
          configuredModel: model,
          modelAvailable: false,
          availableModels: []
        };
      }
      const raw = (await response.json()) as {
        ollama_reachable: boolean;
        endpoint: string;
        configured_model: string;
        model_available: boolean;
        available_models: string[];
      };
      return {
        ollamaReachable: raw.ollama_reachable,
        endpoint: raw.endpoint,
        configuredModel: raw.configured_model,
        modelAvailable: raw.model_available,
        availableModels: raw.available_models
      };
    } catch {
      return {
        ollamaReachable: false,
        endpoint,
        configuredModel: model,
        modelAvailable: false,
        availableModels: []
      };
    }
  }

  async planAutopilot(params: {
    instruction: string;
    activeTabId: string;
    activeTabUrl: string;
    activeTabTitle: string;
    openTabs: Array<{ id: string; title: string; url: string }>;
    settings: AppSettings;
  }): Promise<{
    plannerUsed: string;
    steps: AutopilotStepState[];
    rejectedSteps: string[];
    warnings: string[];
  }> {
    const url = `http://127.0.0.1:${this.port}/api/v1/autopilot/plan`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          instruction: params.instruction,
          active_tab_id: params.activeTabId,
          active_tab_url: params.activeTabUrl,
          active_tab_title: params.activeTabTitle,
          open_tabs: params.openTabs,
          ai_mode: params.settings.aiMode,
          ollama_endpoint: params.settings.ollamaEndpoint,
          model: params.settings.preferredLocalModel
        })
      });

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        planner_used: string;
        steps: Array<{
          step_index: number;
          tool: AutopilotToolName;
          description: string;
          url?: string | null;
          tab_id?: string | null;
          direction?: 'up' | 'down' | 'top' | 'bottom' | null;
          amount_px?: number | null;
          target?: string | null;
          value?: string | null;
          requires_confirmation: boolean;
          confirmation_reason?: string | null;
        }>;
        rejected_steps: string[];
        warnings: string[];
      };

      return {
        plannerUsed: raw.planner_used,
        steps: raw.steps.map((s) => ({
          stepIndex: s.step_index,
          tool: s.tool,
          description: s.description,
          url: s.url ?? null,
          tabId: s.tab_id ?? null,
          direction: s.direction ?? null,
          amountPx: s.amount_px ?? null,
          target: s.target ?? null,
          value: s.value ?? null,
          requiresConfirmation: s.requires_confirmation,
          confirmationReason: s.confirmation_reason ?? null,
          status: 'pending',
          resultMessage: null
        })),
        rejectedSteps: raw.rejected_steps ?? [],
        warnings: raw.warnings ?? []
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Core unreachable';
      return {
        plannerUsed: 'Unavailable',
        steps: [],
        rejectedSteps: [],
        warnings: [msg]
      };
    }
  }

  async runIntelligenceCommand(params: {
    command: string;
    selectedSources: ResearchSourceRecord[];
    providerPreference: ProviderPreference;
    cloudAuthorized: boolean;
    cloudApiKey: string | null;
    settings: AppSettings;
  }): Promise<IntelligenceCommandResult> {
    const url = `http://127.0.0.1:${this.port}/api/v1/intelligence/route`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          command: params.command,
          selected_sources: params.selectedSources.map((s) => ({
            source_id: s.id,
            tab_id: s.tabId,
            title: s.title,
            url: s.url,
            text: s.text,
            excluded: s.excluded
          })),
          ai_mode: params.settings.aiMode,
          provider_preference: params.providerPreference,
          ollama_endpoint: params.settings.ollamaEndpoint,
          local_model: params.settings.preferredLocalModel,
          cloud_endpoint: params.settings.cloudEndpoint,
          cloud_model: params.settings.cloudModel,
          cloud_api_key: params.cloudAuthorized ? params.cloudApiKey : null,
          cloud_authorized: params.cloudAuthorized,
          search_provider: params.settings.searchProvider
        })
      });

      if (!response.ok) {
        throw new Error(`ai-core returned HTTP ${response.status}`);
      }

      const raw = (await response.json()) as {
        intent: IntelligenceIntent;
        answer: string;
        claims: Array<{
          text: string;
          claim_type: 'source-grounded' | 'synthesis' | 'uncertainty';
          citation_indices: number[];
          verified: boolean;
          supporting_quote?: string | null;
        }>;
        comparison_matrix: Array<{
          topic: string;
          agreement: string;
          differences: string;
          citation_indices: number[];
        }>;
        citations: Array<{
          index: number;
          title: string;
          url: string;
          excerpt: string;
          supporting_claims_count: number;
        }>;
        sources_processed: string[];
        provider_used: string;
        inference_location: 'local' | 'cloud' | 'extractive-local' | 'none';
        requires_tab_selection: boolean;
        save_recommended?: boolean;
        warnings: string[];
        latency_ms: number;
      };

      return {
        intent: raw.intent,
        answer: raw.answer,
        claims: raw.claims.map((c) => ({
          text: c.text,
          claimType: c.claim_type,
          citationIndices: c.citation_indices,
          verified: c.verified,
          supportingQuote: c.supporting_quote ?? null
        })),
        comparisonMatrix: raw.comparison_matrix.map((row) => ({
          topic: row.topic,
          agreement: row.agreement,
          differences: row.differences,
          citationIndices: row.citation_indices
        })),
        citations: raw.citations.map((c) => ({
          index: c.index,
          title: c.title,
          url: c.url,
          excerpt: c.excerpt,
          supportingClaimsCount: c.supporting_claims_count
        })),
        sourcesProcessed: raw.sources_processed ?? [],
        providerUsed: raw.provider_used,
        inferenceLocation: raw.inference_location,
        requiresTabSelection: Boolean(raw.requires_tab_selection),
        savedFilePath: null,
        createdSessionId: null,
        conversation: null,
        warnings: raw.warnings ?? [],
        latencyMs: raw.latency_ms ?? 0
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Core unreachable';
      return {
        intent: 'chat',
        answer: `OCTA Intelligence could not reach ai-core (${msg}).`,
        claims: [],
        comparisonMatrix: [],
        citations: [],
        sourcesProcessed: [],
        providerUsed: 'Unavailable',
        inferenceLocation: 'none',
        requiresTabSelection: false,
        savedFilePath: null,
        createdSessionId: null,
        conversation: null,
        warnings: [msg],
        latencyMs: 0
      };
    }
  }

  async getVoicePipelineStatus(ttsVoice: string): Promise<VoicePipelineStatus> {
    const url = `http://127.0.0.1:${this.port}/api/v1/voice/status?tts_voice=${encodeURIComponent(
      ttsVoice
    )}`;
    try {
      const response = await fetch(url, {
        headers: { 'X-OCTA-Token': this.launchToken }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const raw = (await response.json()) as {
        stt_available: boolean;
        tts_available: boolean;
        stt_engine: string;
        tts_engine: string;
        vad_mode: 'silero-vad' | 'energy-rms';
        stt_binary_path?: string | null;
        stt_model_path?: string | null;
        tts_binary_path?: string | null;
        tts_model_path?: string | null;
        warnings: string[];
      };
      return {
        sttAvailable: raw.stt_available,
        ttsAvailable: raw.tts_available,
        sttEngine: raw.stt_engine,
        ttsEngine: raw.tts_engine,
        vadMode: raw.vad_mode,
        sttBinaryPath: raw.stt_binary_path ?? null,
        sttModelPath: raw.stt_model_path ?? null,
        ttsBinaryPath: raw.tts_binary_path ?? null,
        ttsModelPath: raw.tts_model_path ?? null,
        warnings: raw.warnings ?? []
      };
    } catch {
      return {
        sttAvailable: false,
        ttsAvailable: false,
        sttEngine: 'whisper.cpp (offline)',
        ttsEngine: 'piper-tts (offline)',
        vadMode: 'energy-rms',
        sttBinaryPath: null,
        sttModelPath: null,
        ttsBinaryPath: null,
        ttsModelPath: null,
        warnings: ['ai-core voice status endpoint unreachable.']
      };
    }
  }

  async transcribeVoiceAudio(
    audioBase64: string,
    silenceMs: number
  ): Promise<VoiceTranscribeResult> {
    const url = `http://127.0.0.1:${this.port}/api/v1/voice/transcribe`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          audio_base64: audioBase64,
          silence_ms: silenceMs,
          sample_rate: 16000
        })
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const raw = (await response.json()) as {
        available: boolean;
        vad_detected_speech: boolean;
        transcript: string;
        stt_engine: string;
        vad_mode: 'silero-vad' | 'energy-rms';
        fallback_reason?: string | null;
        latency_ms: number;
      };
      return {
        available: raw.available,
        vadDetectedSpeech: raw.vad_detected_speech,
        transcript: raw.transcript,
        sttEngine: raw.stt_engine,
        vadMode: raw.vad_mode,
        fallbackReason: raw.fallback_reason ?? null,
        latencyMs: raw.latency_ms ?? 0
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Core unreachable';
      return {
        available: false,
        vadDetectedSpeech: false,
        transcript: '',
        sttEngine: 'whisper.cpp',
        vadMode: 'energy-rms',
        fallbackReason: msg,
        latencyMs: 0
      };
    }
  }

  async synthesizeVoiceSpeech(text: string, ttsVoice: string): Promise<VoiceSynthesizeResult> {
    const url = `http://127.0.0.1:${this.port}/api/v1/voice/synthesize`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OCTA-Token': this.launchToken
        },
        body: JSON.stringify({
          text,
          tts_voice: ttsVoice
        })
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const raw = (await response.json()) as {
        available: boolean;
        audio_base64?: string | null;
        mime_type: string;
        tts_engine: string;
        fallback_reason?: string | null;
        latency_ms: number;
      };
      return {
        available: raw.available,
        audioBase64: raw.audio_base64 ?? null,
        mimeType: raw.mime_type || 'audio/wav',
        ttsEngine: raw.tts_engine,
        fallbackReason: raw.fallback_reason ?? null,
        latencyMs: raw.latency_ms ?? 0
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Core unreachable';
      return {
        available: false,
        audioBase64: null,
        mimeType: 'audio/wav',
        ttsEngine: 'piper-tts',
        fallbackReason: msg,
        latencyMs: 0
      };
    }
  }

  stop(): void {
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
      this.proc = null;
    }
  }
}
