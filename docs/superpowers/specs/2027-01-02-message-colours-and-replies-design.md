# Message colours and reply pills: design

## Why

An agent's message has no background, so it runs into the page. People also have to type short answers such as “Yes” or “Wait”. The chat should be easier to scan and quicker to answer.

## Goals

- Messages stand out from the page with a light tint by default, in light and dark mode.
- Developers can change the background and text of the agent's and the person's messages separately.
- The app can show reply pills under the latest message. One tap sends the reply as the person's message, without pressing Send.
- Developers can change how the pills look.

## Not goals

- The library doesn't write replies. They come only from the app, which may ask its own agent for them. AG-UI events never set them.
- A reply never approves an action. That stays with `<agentry-request>`.
- Starter suggestions keep filling the chat box, for the person to check.

## Approaches

1. **The app sets `chat.replies` (picked).** It decides what may be sent in the person's name. It has to pass on its agent's ideas itself.
2. **The agent sets them through an AG-UI event.** Less work for the app, but agent text would become one-tap messages nobody vetted. Ruled out by “provided we are getting it from the client or the product or the developer”.
3. **A new pill component.** A second element with the same job as `<agentry-suggestions>`. Reusing that one keeps one look and one set of variables.

## Behaviour

- `replies` shows four at most, and leaves out empty ones.
- They're hidden while the agent works. A new message, a new run, an error or `clear()` removes them.
- A tap adds the message and emits the usual `agentry-send`. If the app refuses it, the message goes and the replies return.
- A draft in the chat box is left alone. Keyboard focus moves to the conversation, so phones don't open their keyboard.
- Starter suggestions are hidden while replies show: two rows of pills that act differently invite mistakes.

## Variables

| Variable | Default |
| --- | --- |
| `--agentry-agent-background` | A light tint of the accent, or a soft blue without one |
| `--agentry-agent-text` | The page's text colour |
| `--agentry-agent-padding` | Same as the person's message. `0` with a `transparent` background gives the old look |
| `--agentry-user-background` | `--agentry-surface` as before, or a slightly deeper grey than it was |
| `--agentry-user-text` | `--agentry-text`, as before |
| `--agentry-suggestion-background`, `-text`, `-border`, `-radius` | The look they had |

An agent's message keeps the full width, so tables have room and its edge doesn't move while text streams in.
