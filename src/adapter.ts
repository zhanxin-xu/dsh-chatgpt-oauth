import { Quota } from "./quota.js";
import { route } from "./route.js";
import OpenAI from "openai";
import { request, translate, type RequestOptions } from "./protocol.js";
import type { ChatGPTModel } from "../vendor/siwc/types.js";
import type { ResponseCreateParamsStreaming } from "openai/resources/responses/responses";
import {
  readSearch,
  searchBody,
  searchModel,
  type SearchRequest,
} from "./search.js";
export { route };
export const endpoint = "https://api.openai.com/v1/responses";
export function safeError(error: unknown) {
  const { code, param, status, message } = (error ?? {}) as {
    code?: string;
    param?: string;
    status?: number;
    message?: string;
  };
  if (code === "revocation_failed")
    return "已清除本地令牌，请在 ChatGPT 设置中确认解除授权。";
  if (param === "service_tier" || message?.includes("service_tier"))
    return "当前账号或模型不能使用 Fast 模式，请点输入框旁的闪电按钮关闭。";
  if (status === 429)
    return "额度或频率已达上限，请查看 ChatGPT 用量，稍后再试。";
  if (status === 401 || status === 403)
    return "授权失效或没有模型权限，请重新登录并确认套餐授权。";
  if (message === "unsupported_attachment")
    return "此版本仅支持文本和本地工具，请移除文件或图片。";
  if (message === "search_unavailable")
    return "ChatGPT 没有执行搜索，请稍后再试。";
  if (message === "truncated") return "生成中断，请检查网络后重试。";
  if (code?.startsWith("storage"))
    return "无法读取安全存储，请检查系统钥匙串是否已解锁。";
  if (code === "cancelled") return "已取消登录。";
  if (code === "browser_unavailable")
    return "无法启动默认浏览器，请检查系统设置。";
  if (code === "sharing_not_enabled") return "请开启 ChatGPT 套餐授权。";
  if (code === "sign_in_required" || code === "reauth_required")
    return "请在设置中重新登录 ChatGPT。";
  return (
    "请求未完成，请检查网络和授权。" +
    (status
      ? " HTTP " + status
      : code && /^[a-z_]{3,50}$/.test(code)
        ? " " + code
        : "")
  );
}
// Only accounting is best-effort. Provider and cancellation errors still flow to DSH.
function observeQuota(fn: () => void) {
  try {
    fn();
  } catch {
    /* never interfere with generation */
  }
}
const modelInfo = (m: ChatGPTModel) => ({
  id: m.slug,
  name: m.displayName,
  provider: route,
  inputModalities: ["text"],
});
class Provider {
  providerInfo() {
    return { id: route, name: "ChatGPT · 订阅" };
  }
  providerRetryPolicy() {
    return undefined;
  }
  imageRequestPricing() {
    return undefined;
  }
  imageRequestTarget() {
    throw Error("unsupported_attachment");
  }
}
/** Settle with the promise, or fail as soon as the caller gives up. */
async function until<T>(promise: Promise<T>, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!signal) return promise;
  let stop!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  return Promise.race([promise, aborted]).finally(() =>
    signal.removeEventListener("abort", stop),
  );
}
/**
 * Holds the route while the sign-in and model list load. DSH reports a plugin
 * as enabled before that, and a conversation that has just updated this plugin
 * would otherwise fail with NO_ADAPTER.
 */
export class Starting extends Provider {
  constructor(
    private readonly ready: Promise<Adapter>,
    private readonly patience = 3000,
  ) {
    super();
  }
  // The picker also shows other providers, so a slow network must not hold it.
  async listModels() {
    return until(this.ready, AbortSignal.timeout(this.patience)).then(
      (adapter) => adapter.listModels(),
      () => [],
    );
  }
  async resolveModel(provider: string, id: string, signal?: AbortSignal) {
    return (await until(this.ready, signal)).resolveModel(provider, id);
  }
  async prepareCall(provider: string, id: string, signal?: AbortSignal) {
    return (await until(this.ready, signal)).prepareCall(provider, id);
  }
  async *stream(o: RequestOptions) {
    yield* (await until(this.ready, o.signal)).stream(o);
  }
}
export class Adapter extends Provider {
  readonly quota = new Quota();
  private sequence = 0;
  readonly stop = new AbortController();
  // Hidden models only leave the picker; conversations already using one keep working.
  hidden: ReadonlySet<string> = new Set();
  fast = false;
  constructor(
    readonly models: ChatGPTModel[],
    private readonly token: (signal: AbortSignal) => Promise<string>,
  ) {
    super();
  }
  async listModels() {
    return this.models.filter((m) => !this.hidden.has(m.slug)).map(modelInfo);
  }
  async resolveModel(provider: string, id: string) {
    const m = this.models.find((x) => x.slug === id);
    if (!m || provider !== route) throw Error("请刷新 ChatGPT 模型列表。");
    return {
      ...modelInfo(m),
      ...(/^(gpt-[56]|o[34])/.test(id) && !id.includes("chat")
        ? {
            reasoning: {
              efforts: ["low", "medium", "high"].map((id) => ({
                id,
                name: id,
              })),
            },
          }
        : {}),
    };
  }
  async prepareCall(provider: string, id: string) {
    return {
      model: await this.resolveModel(provider, id),
      stream: (o: RequestOptions) => this.stream(o),
    };
  }
  /** Send one request and read the limits it reports. */
  private async send(
    body: ResponseCreateParamsStreaming,
    signal: AbortSignal,
    seq: number,
  ) {
    const token = await this.token(signal);
    signal.throwIfAborted();
    const pkg = "@deepseek-ai/dsh-llm";
    const attribution = await import(pkg)
      .then((m) => m.attributionHeaders()["user-agent"])
      .catch(
        () =>
          "deepseek-harness (https://github.com/deepseek-ai/deepseek-harness)",
      );
    const client = new OpenAI({
      apiKey: token,
      baseURL: "https://api.openai.com/v1",
      organization: null,
      project: null,
      maxRetries: 0,
      logLevel: "off",
      fetch: async (url, init) => {
        if (String(url) !== endpoint || init?.method !== "POST")
          throw Error("invalid_destination");
        const reply = await fetch(endpoint, {
          method: "POST",
          body: init.body,
          signal: init.signal,
          redirect: "error",
          headers: {
            "user-agent": attribution,
            "content-type": "application/json",
            accept: "text/event-stream",
            authorization: "Bearer " + token,
          },
        });
        observeQuota(() => this.quota.headers(reply.headers, seq));
        return reply;
      },
    });
    if (this.fast && this.models.find((m) => m.slug === body.model)?.fast)
      // The subscription endpoint takes the catalog's id and rejects the API's "fast" alias.
      body = { ...body, service_tier: "priority" };
    const events = await client.responses.create(body, { signal });
    const quota = this.quota;
    async function* observed() {
      for await (const e of events) {
        observeQuota(() => quota.event(e, seq));
        yield e;
      }
    }
    return observed();
  }
  async search({ query }: SearchRequest, signal?: AbortSignal) {
    const model = searchModel(this.models);
    const all = AbortSignal.any([
      this.stop.signal,
      AbortSignal.timeout(60000),
      ...(signal ? [signal] : []),
    ]);
    const seq = ++this.sequence;
    try {
      return await readSearch(
        await this.send(searchBody(model, query), all, seq),
      );
    } catch (error) {
      observeQuota(() => this.quota.event(error, seq));
      if (signal?.aborted) throw signal.reason;
      throw Error("ChatGPT 搜索失败：" + safeError(error), { cause: error });
    }
  }
  async *stream(o: RequestOptions) {
    const signal = AbortSignal.any([
      this.stop.signal,
      AbortSignal.timeout(600000),
      ...(o.signal ? [o.signal] : []),
    ]);
    const seq = ++this.sequence;
    try {
      await this.resolveModel(o.provider, o.model);
      yield* translate(
        await this.send(request(o), signal, seq),
        new Set(o.tools?.map((t) => t.name)),
      );
    } catch (error) {
      observeQuota(() => this.quota.event(error, seq));
      const aborted = o.signal?.aborted || this.stop.signal.aborted;
      yield {
        type: "finish",
        reason: {
          kind: aborted ? "aborted" : "error",
          failure: {
            code: aborted ? "ABORTED" : "CHATGPT_REQUEST",
            message: aborted ? "已取消" : safeError(error),
          },
        },
      };
    }
  }
}
