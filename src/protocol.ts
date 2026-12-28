import type {
  ResponseStreamEvent,
  ResponseCreateParamsStreaming,
  ResponseInput,
} from "openai/resources/responses/responses";
type Block =
  | { type: "text"; text: string }
  | { type: "tool-call"; id: string; name: string; arguments: string }
  | { type: "tool-result"; toolCallId: string; content: Block[] }
  | { type: "image" | "file" | "reasoning" | "tool-addition" | "tool-removal" };
export interface RequestOptions {
  provider: string;
  model: string;
  system?: string;
  signal?: AbortSignal;
  reasoningEffort?: string;
  messages: {
    role: "system" | "developer" | "assistant" | "user" | "tool";
    content: readonly Block[];
    toolCallId?: string;
  }[];
  tools?: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }[];
}
function output(content: readonly Block[]) {
  return content
    .map((b) => (b.type === "text" ? b.text : "[non-text tool output omitted]"))
    .join("\n");
}
export function request(o: RequestOptions): ResponseCreateParamsStreaming {
  const input: ResponseInput = [];
  for (const m of o.messages) {
    if (m.role === "tool" && m.toolCallId) {
      input.push({
        type: "function_call_output",
        call_id: m.toolCallId,
        output: output(m.content),
      });
      continue;
    }
    for (const b of m.content) {
      switch (b.type) {
        case "text":
          if (b.text)
            input.push({
              role:
                m.role === "system"
                  ? "developer"
                  : m.role === "tool"
                    ? "user"
                    : m.role,
              content: b.text,
            });
          break;
        case "tool-call":
          input.push({
            type: "function_call",
            namespace: "dsh",
            call_id: b.id,
            name: b.name,
            arguments: b.arguments,
          });
          break;
        case "tool-result":
          input.push({
            type: "function_call_output",
            call_id: b.toolCallId,
            output: output(b.content),
          });
          break;
        case "image":
        case "file":
          throw Error("unsupported_attachment");
      }
    }
  }
  return {
    model: o.model,
    stream: true,
    store: false,
    input,
    instructions: o.system,
    ...(o.tools?.length
      ? {
          tools: [
            {
              type: "namespace",
              name: "dsh",
              description: "Local DSH tools",
              tools: o.tools.map(({ name, description, parameters }) => ({
                type: "function",
                name,
                description,
                parameters,
                strict: false,
              })),
            },
          ],
        }
      : {}),
    ...(o.reasoningEffort &&
    ["low", "medium", "high"].includes(o.reasoningEffort)
      ? {
          reasoning: { effort: o.reasoningEffort as "low" | "medium" | "high" },
        }
      : {}),
  };
}
export async function* translate(
  events: AsyncIterable<ResponseStreamEvent>,
  allowed: Set<string>,
) {
  let index = 0,
    calls = 0,
    text = "",
    opened = false;
  function* close() {
    if (opened) {
      yield {
        type: "block-end",
        index: index++,
        block: { type: "text", text },
      };
      text = "";
      opened = false;
    }
  }
  for await (const e of events) {
    if (
      e.type === "response.output_text.delta" ||
      e.type === "response.refusal.delta"
    ) {
      if (!opened) {
        opened = true;
        yield { type: "block-start", index, blockType: "text" };
      }
      text += e.delta;
      yield { type: "text-delta", index, text: e.delta };
    } else if (e.type === "response.output_item.done") {
      const item = e.item;
      yield* close();
      if (item.type === "function_call") {
        if (
          !allowed.has(item.name) ||
          (item.namespace && item.namespace !== "dsh") ||
          !item.call_id
        )
          throw Error("unknown_tool");
        JSON.parse(item.arguments);
        const { call_id: id, name } = item;
        yield { type: "block-start", index, blockType: "tool-call" };
        yield {
          type: "tool-call-delta",
          index,
          id,
          name,
          argumentsDelta: item.arguments,
        };
        yield {
          type: "block-end",
          index: index++,
          block: { type: "tool-call", id, name, arguments: item.arguments },
        };
        calls++;
      }
    } else if (
      e.type === "response.completed" ||
      e.type === "response.incomplete"
    ) {
      yield* close();
      const u = e.response.usage;
      if (u)
        yield {
          type: "usage",
          usage: {
            inputTokens: u.input_tokens,
            outputTokens: u.output_tokens,
            cacheReadTokens: u.input_tokens_details?.cached_tokens,
            reasoningTokens: u.output_tokens_details?.reasoning_tokens,
          },
        };
      if (
        e.type === "response.incomplete" &&
        e.response.incomplete_details?.reason !== "max_output_tokens"
      )
        throw Error("incomplete");
      yield {
        type: "finish",
        reason: {
          kind:
            e.type === "response.incomplete"
              ? "max-tokens"
              : calls
                ? "tool-calls"
                : "stop",
        },
      };
      return;
    } else if (e.type === "response.failed" || e.type === "error")
      throw Error("response_failed");
  }
  throw Error("truncated");
}
