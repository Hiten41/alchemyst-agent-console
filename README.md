# Agent Console

A Next.js App Router client for the Alchemyst mock agent server. The socket listener buffers numbered frames until earlier frames arrive. React renders the ordered events and acknowledges tool calls in its layout effect after the card is committed.

## Run locally

Start the [provided backend](https://github.com/Alchemyst-ai/hiring/tree/main/June-2026_FullStackAI/agent-server) on port 4747. For local development the backend supports npm install, npm run build and npm start. Add -- --mode chaos to the backend start command for fault injection.

Use Node 22.18 or newer. In this repository run:

    npm install
    npm run build
    npm run start

Open http://localhost:3000. Try “Summarise the Q3 report”, “compare results” and “inspect the database schema”. Expand a trace group to see the text. Open the context tree and move the snapshot slider to inspect earlier versions. Run the protocol tests with node --test protocol.test.mjs.

## Connection and rendering states

    Connecting → Open → RESUME(committed cursor) → Ready
    Ready → User message → Streaming → Tool pending → Streaming → End
    Open → Disconnected → Backoff → Connecting
    Ordered frame batch → React commit → Advance cursor / acknowledge tool cards

## Recorded evidence

![Streaming tool call](media/stream.png)
The recording opens with a normal-mode lookup, then switches to chaos mode. The chaos log covers the full six-prompt test session.

[Watch the chaos demonstration](https://hiten41.github.io/alchemyst-agent-console/) · [Download MP4](https://raw.githubusercontent.com/Hiten41/alchemyst-agent-console/main/media/chaos.mp4) · [Normal server log](media/normal-log.json) · [Chaos server log](media/chaos-log.json)

This implementation and its verification were prepared with Codex assistance. The supplied agent server was used unchanged.

