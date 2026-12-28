import type { AgentryMarkdown } from './markdown.ts';
import type { AgentryReasoning } from './reasoning.ts';
import type { AgentryRequest, Interrupt } from './request.ts';
import type { AgentryToolCall } from './tool-call.ts';

/** Any AG-UI event. Types the adapter doesn't know are ignored. */
export interface AgUiEvent { type: string; [field: string]: unknown }
export interface AgUiInfo {
  id: string;
  /** Who sent a message: `assistant`, `user`, `system` or `developer`. */
  role?: string;
  /** The tool's name. */
  name?: string;
  /** The message a tool call belongs to. */
  parentId?: string;
  /** Set when a subagent sent it. */
  subagentRunId?: string;
}
type Text = Pick<AgentryMarkdown, 'append' | 'finish'>;

/** Your app creates and places the elements. Return nothing to leave something out. */
export interface AgUiHost {
  message?(info: AgUiInfo): (Text & { incomplete?: boolean }) | null | undefined | void;
  reasoning?(info: AgUiInfo): Pick<AgentryReasoning, 'append' | 'finish'> | null | undefined | void;
  toolCall?(info: AgUiInfo): Pick<AgentryToolCall, 'name' | 'status' | 'appendArgs' | 'args' | 'result'> | null | undefined | void;
  /** Called when a run pauses for a person. Send the element's `agentry-response` detail back as `resume`. */
  request?(interrupts: Interrupt[]): Pick<AgentryRequest, 'toolCalls' | 'requests'> | null | undefined | void;
}

type Kind = 'message' | 'reasoning' | 'tool';
interface Call { name: string; args: string; view: ReturnType<NonNullable<AgUiHost['toolCall']>>; ended: boolean }

/**
 * Passes AG-UI events to elements. It never runs a tool or answers a request, it leaves application
 * state to your app, and it never shows encrypted reasoning.
 */
export function createAgUiAdapter(host: AgUiHost): { handle(event: AgUiEvent): void } {
  const open = { message: new Map<string, ReturnType<NonNullable<AgUiHost['message']>>>(), reasoning: new Map<string, ReturnType<NonNullable<AgUiHost['reasoning']>>>() };
  const calls = new Map<string, Call>();
  /** The chunk series in progress for each sender. Chunks have no start or end events. */
  const chunk = new Map<string, { kind: Kind; id: string }>();

  const start = (kind: 'message' | 'reasoning', id: string, e: AgUiEvent) => {
    if (!open[kind].has(id)) open[kind].set(id, host[kind]?.(info(id, e)) as never);
  };
  const add = (kind: 'message' | 'reasoning', id: string, e: AgUiEvent) => { start(kind, id, e); open[kind].get(id)?.append(str(e.delta)); };
  const end = (kind: 'message' | 'reasoning', id: string) => { open[kind].get(id)?.finish(); open[kind].delete(id); };
  const info = (id: string, e: AgUiEvent): AgUiInfo => ({
    id,
    ...(e.role ? { role: str(e.role) } : e.type.startsWith('TEXT') ? { role: 'assistant' } : {}),
    ...(e.toolCallName ? { name: str(e.toolCallName) } : {}),
    ...(e.parentMessageId ? { parentId: str(e.parentMessageId) } : {}),
    ...(e.subagentRunId ? { subagentRunId: str(e.subagentRunId) } : {}),
  });

  const startCall = (id: string, e: AgUiEvent): Call => {
    let call = calls.get(id);
    if (!call) {
      call = { name: str(e.toolCallName), args: '', view: host.toolCall?.(info(id, e)), ended: false };
      if (call.view) { call.view.name = call.name; call.view.status = 'running'; }
      calls.set(id, call);
    }
    return call;
  };
  const addArgs = (id: string, e: AgUiEvent) => { const c = startCall(id, e); c.args += str(e.delta); if (e.delta) c.view?.appendArgs(str(e.delta)); };
  const endCall = (id: string) => { const c = calls.get(id); if (c && !c.ended) { c.ended = true; if (c.view) c.view.args = c.args; } };

  const endChunk = (lane: string) => {
    const c = chunk.get(lane);
    if (!c) return;
    chunk.delete(lane);
    if (c.kind === 'tool') endCall(c.id); else end(c.kind, c.id);
  };
  const onChunk = (kind: Kind, lane: string, id: string, e: AgUiEvent) => {
    const now = chunk.get(lane);
    if (now && (now.kind !== kind || (id && id !== now.id))) endChunk(lane);
    const use = id || chunk.get(lane)?.id;
    if (!use) return; // a first chunk must name its message
    chunk.set(lane, { kind, id: use });
    if (kind === 'tool') addArgs(use, e); else if (e.delta) add(kind, use, e); else start(kind, use, e);
  };
  const endAll = (incomplete: boolean) => {
    for (const lane of [...chunk.keys()]) if (!incomplete || chunk.get(lane)!.kind === 'tool') endChunk(lane);
    chunk.clear();
    for (const [id, m] of open.message) { m?.finish(); if (m && incomplete) m.incomplete = true; open.message.delete(id); }
    for (const id of [...open.reasoning.keys()]) end('reasoning', id);
  };

  return {
    handle(e) {
      const lane = str(e.subagentRunId);
      const id = str(e.type.startsWith('TOOL') ? e.toolCallId : e.messageId);
      if (!e.type.endsWith('_CHUNK') && /^(TEXT|TOOL|REASONING)_/.test(e.type)) endChunk(lane);
      switch (e.type) {
        case 'TEXT_MESSAGE_START': start('message', id, e); break;
        case 'TEXT_MESSAGE_CONTENT': add('message', id, e); break;
        case 'TEXT_MESSAGE_END': end('message', id); break;
        case 'TEXT_MESSAGE_CHUNK': onChunk('message', lane, id, e); break;
        case 'REASONING_MESSAGE_START': start('reasoning', id, e); break;
        case 'REASONING_MESSAGE_CONTENT': add('reasoning', id, e); break;
        case 'REASONING_MESSAGE_END': end('reasoning', id); break;
        case 'REASONING_MESSAGE_CHUNK': onChunk('reasoning', lane, id, e); break;
        case 'TOOL_CALL_START': startCall(id, e); break;
        case 'TOOL_CALL_ARGS': addArgs(id, e); break;
        case 'TOOL_CALL_END': endCall(id); break;
        case 'TOOL_CALL_CHUNK': onChunk('tool', lane, id, e); break;
        case 'TOOL_CALL_RESULT': {
          const view = calls.get(id)?.view;
          endCall(id);
          if (view) { view.result = resultText(e.content); view.status = 'done'; }
          break;
        }
        case 'RUN_FINISHED': {
          const outcome = e.outcome as { type?: string; interrupts?: Interrupt[] } | undefined;
          for (const c of calls.keys()) endCall(c);
          endAll(outcome?.type === 'cancelled');
          if (outcome?.type !== 'interrupt' || !outcome.interrupts?.length) break;
          const needed = outcome.interrupts.flatMap((i) => (i.toolCallId && calls.has(i.toolCallId) ? [i.toolCallId] : []));
          for (const c of needed) { const v = calls.get(c)!.view; if (v) v.status = 'waiting'; }
          const view = host.request?.(outcome.interrupts);
          if (view) {
            // Inputs first, so a request is never shown without them.
            view.toolCalls = [...new Set(needed)].map((c) => ({ id: c, name: calls.get(c)!.name, args: calls.get(c)!.args || '{}' }));
            view.requests = outcome.interrupts;
          }
          break;
        }
        case 'RUN_ERROR':
          endAll(true);
          for (const c of calls.values()) if (c.view && c.view.status !== 'done') c.view.status = 'failed';
          break;
      }
    },
  };
}

/** A result's text. Attached media is named, not shown. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((p) => (p?.type === 'text' ? str(p.text) : `[${str(p?.type) || 'attachment'}]`)).join('\n');
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
