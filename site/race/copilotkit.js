import { AbstractAgent } from '@ag-ui/client';
import { CopilotChat, CopilotKitProvider } from '@copilotkit/react-core/v2';
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { Observable } from 'rxjs';
import { lane } from './lane.js';

/** An agent inside the page: it sends what the race hands it, as the same AG-UI events the agentry-ui lane gets. */
class Local extends AbstractAgent {
  run({ threadId, runId }) {
    return new Observable((out) => {
      out.next({ type: 'RUN_STARTED', threadId, runId });
      out.next({ type: 'TEXT_MESSAGE_START', messageId: runId, role: 'assistant' });
      this.feed = {
        add(delta) { out.next({ type: 'TEXT_MESSAGE_CONTENT', messageId: runId, delta }); },
        end() { out.next({ type: 'TEXT_MESSAGE_END', messageId: runId }); out.next({ type: 'RUN_FINISHED', threadId, runId }); out.complete(); },
      };
      this.started?.();
    });
  }
  clone() { return this; }
}

await lane(async (host) => {
  let root;
  const open = async () => {
    root?.unmount();
    const agent = new Local({ agentId: 'default' });
    root = createRoot(host);
    root.render(h(CopilotKitProvider, { selfManagedAgents: { default: agent }, enableInspector: false }, h(CopilotChat, { agentId: 'default', threadId: 'race', welcomeScreen: false })));
    await new Promise((r) => setTimeout(r, 300));
    return agent;
  };
  let agent = await open(), used = false;
  return {
    async clear() { if (used) agent = await open(); used = true; },
    start(question) {
      const waiting = [];
      let ended = false;
      agent.started = () => { for (const p of waiting) agent.feed.add(p); if (ended) agent.feed.end(); agent.live = true; };
      agent.addMessage({ id: crypto.randomUUID(), role: 'user', content: question });
      void agent.runAgent();
      return { add(p) { if (agent.live) agent.feed.add(p); else waiting.push(p); }, end() { if (agent.live) agent.feed.end(); else ended = true; } };
    },
    text: () => [...host.querySelectorAll('[data-testid="copilot-assistant-message"], .copilotKitAssistantMessage')].at(-1)?.textContent ?? '',
  };
});
