# Message colours and reply pills: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Tinted, customizable messages, and app-supplied reply pills that send on tap.

**Architecture:** CSS variables in `message.ts` and `suggestions.ts`. `chat.ts` places a second `<agentry-suggestions>` at the end of its thread and sends a picked reply the way the chat box does.

**Spec:** `docs/superpowers/specs/2027-01-02-message-colours-and-replies-design.md`

## Global constraints

- No runtime dependencies, `innerHTML` or inline styles. `npm run size` stays within `scripts/budgets.json`.
- `custom-elements.json` lists every property, part and variable. Tests compare it with the source.

## Review focus

- App sets replies before the run finishes: they appear when it does.
- App refuses the message: it goes, and the replies return.
- Someone has a draft: a tap keeps it.
- Blank, missing or too many replies: blanks are left out, four show.
- Approval waiting: a tap emits `agentry-send` only, never `agentry-response`.

### Task 1: Message colours

**Files:** `src/message.ts`, `test/chat.spec.ts`

- [x] Test: an agent's message is filled and full width; each variable changes only its own side; the old look can be restored. See it fail.
- [x] Add the variables from the spec. See it pass.

### Task 2: Pill colours

**Files:** `src/suggestions.ts`, `test/ready-chat.spec.ts`

- [x] Test: the four `--agentry-suggestion-*` variables apply, and hover keeps the chosen background. See it fail.
- [x] Add the variables. See it pass.

### Task 3: Replies

**Files:** `src/chat.ts`, `src/thread.ts`, `test/ready-chat.spec.ts`

**Produces:** `AgentryChat.replies: readonly string[]`, part `replies`; `AgentryThread.focus(options?: FocusOptions): void`

- [x] Test each line of the spec's Behaviour and of Review focus. See them fail.
- [x] Implement. See them pass.

### Task 4: Documentation and examples

**Files:** `custom-elements.json`, `README.md`, `llms.txt`, `skills/agentry-ui/SKILL.md`, `stories/{chat,thread,theming}.stories.js`, `site/src/{catalog,play,dom}.js`

- [x] Describe the new properties, part and variables. Show replies in the chat and thread stories and on the chat's page. Add message and pill colours to the theme builder.
- [x] Check light and dark by eye, then run types, size, all tests and the Storybook build.
