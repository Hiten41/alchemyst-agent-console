"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { OrderedBuffer, diffKind } from "./ordering";
import type { ServerMessage as Frame } from "./protocol";
type Row = { frame: Frame; time: number };
function Tree({
  value,
  previous,
  label,
}: {
  value: unknown;
  previous: unknown;
  label: string;
}) {
  const [open, setOpen] = useState(false),
    [limit, setLimit] = useState(30);
  const obj = value !== null && typeof value === "object";
  const current = obj ? (value as Record<string, unknown>) : {};
  const old =
    previous && typeof previous === "object"
      ? (previous as Record<string, unknown>)
      : {};
  const keys = open
    ? Array.from(new Set([...Object.keys(current), ...Object.keys(old)]))
    : [];
  const mark = diffKind(value, previous);
  return (
    <div className={"node " + mark}>
      {obj ? (
        <>
          <button onClick={() => setOpen(!open)}>
            {open ? "−" : "+"} {label}
          </button>
          {open &&
            keys
              .slice(0, limit)
              .map((k) => (
                <Tree key={k} label={k} value={current[k]} previous={old[k]} />
              ))}
          {open && keys.length > limit && (
            <button onClick={() => setLimit(limit + 30)}>Show more</button>
          )}
        </>
      ) : (
        <span>
          {label} ·{" "}
          {String(value === undefined ? previous : value).slice(0, 500)} {mark}
        </span>
      )}
    </div>
  );
}
export default function Page() {
  const [rows, setRows] = useState<Row[]>([]),
    [status, setStatus] = useState("Connecting"),
    [draft, setDraft] = useState(""),
    [prompts, setPrompts] = useState<string[]>([]),
    [filter, setFilter] = useState(""),
    [history, setHistory] = useState(-1),
    [ctx, setCtx] = useState(""),
    [type, setType] = useState("All"),
    [notices, setNotices] = useState<string[]>([]);
  const socket = useRef<WebSocket | null>(null),
    commit = useRef(0),
    offset = useRef(0),
    orderRef = useRef(new OrderedBuffer<Frame>()),
    lastProgress = useRef(0),
    active = useRef(false),
    awaiting = useRef(new Map<string, number>()),
    acks = useRef(new Set<string>());
  useEffect(() => {
    let stopped = false,
      delay = 500,
      retry: ReturnType<typeof setTimeout>,
      opened = false;

    let gapTimer: ReturnType<typeof setTimeout> | undefined;
    const watchdog = setInterval(() => {
      const ws = socket.current;
      if (
        active.current &&
        ws?.readyState === WebSocket.OPEN &&
        Date.now() - lastProgress.current >= 1000
      ) {
        ws.send(
          JSON.stringify({
            type: "RESUME",
            last_seq: Math.max(0, commit.current - offset.current),
          }),
        );
        lastProgress.current = Date.now();
      }
    }, 250);
    function connect() {
      const ws = new WebSocket("ws://localhost:4747/ws");
      socket.current = ws;
      ws.onopen = () => {
        if (stopped) return;
        if (opened || commit.current === 0)
          ws.send(
            JSON.stringify({
              type: "RESUME",
              last_seq: Math.max(0, commit.current - offset.current),
            }),
          );
        opened = true;
        delay = 500;
        setStatus("Connected");
      };
      ws.onmessage = (e) => {
        if (stopped) return;
        let f: Frame;
        try {
          f = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!f || !Number.isSafeInteger(f.seq)) return;
        const order = orderRef.current;
        const rawSeq = f.seq;
        // Replay may deliver a call while the server is delaying its original send.
        // Retry on late delivery only while the rendered card still lacks a result.
        if (f.type === "TOOL_RESULT") awaiting.current.delete(f.call_id);
        if (f.type === "TOOL_CALL" && acks.current.has(f.call_id)) {
          const sent = awaiting.current.get(f.call_id);
          if (sent !== undefined && Date.now() - sent > 800) {
            ws.send(JSON.stringify({ type: "TOOL_ACK", call_id: f.call_id }));
            awaiting.current.set(f.call_id, Date.now());
          }
        }
        if (f.type === "PING" && rawSeq > order.received) {
          ws.send(JSON.stringify({ type: "PONG", echo: f.challenge }));
          if (!f.challenge)
            setNotices((n) => [...n, "Empty heartbeat acknowledged"]);
        }
        if (f.seq <= order.received) return;
        if (f.seq > order.received + 1)
          setNotices((n) => [...n, "Buffered out-of-order frame " + f.seq]);
        const batch = order
          .accept(f)
          .map((frame) => ({
            frame: { ...frame, seq: frame.seq + offset.current },
            time: Date.now(),
          }));
        if (batch.length) {
          for (const { frame } of batch) {
            if (frame.type !== "PING") lastProgress.current = Date.now();
            if (frame.type === "STREAM_END") active.current = false;
          }
          setRows((old) => old.concat(batch));
        }
        if (!order.hasGap) {
          clearTimeout(gapTimer);
          gapTimer = undefined;
        } else if (!gapTimer)
          gapTimer = setTimeout(() => {
            gapTimer = undefined;
            if (ws.readyState === 1 && order.hasGap)
              ws.send(
                JSON.stringify({
                  type: "RESUME",
                  last_seq: Math.max(0, commit.current - offset.current),
                }),
              );
          }, 350);
      };
      ws.onclose = () => {
        if (stopped) return;
        setStatus("Reconnecting");
        setNotices((n) => [
          ...n,
          "Disconnected · replay requested on reconnect",
        ]);
        retry = setTimeout(connect, delay);
        delay = Math.min(10000, delay * 2);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearInterval(watchdog);
      clearTimeout(retry);
      clearTimeout(gapTimer);
      socket.current?.close();
    };
  }, []);
  useLayoutEffect(() => {
    for (
      let i = rows.length - 1;
      i >= 0 && rows[i].frame.seq > commit.current;
      i--
    ) {
      const f = rows[i].frame;
      if (
        f.type === "TOOL_CALL" &&
        !acks.current.has(f.call_id) &&
        socket.current?.readyState === 1
      ) {
        socket.current.send(
          JSON.stringify({ type: "TOOL_ACK", call_id: f.call_id }),
        );
        acks.current.add(f.call_id);
        awaiting.current.set(f.call_id, Date.now());
      }
    }
    if (rows.length) commit.current = rows[rows.length - 1].frame.seq;
  }, [rows]);
  const groups: { row: Row; text: string; count: number; end: number }[] = [];
  const results = new Map<string, unknown>();
  for (const row of rows) {
    const f = row.frame,
      last = groups.at(-1);
    if (f.type === "TOOL_RESULT") results.set(f.call_id, f.result);
    if (
      f.type === "TOKEN" &&
      last?.row.frame.type === "TOKEN" &&
      last.row.frame.stream_id === f.stream_id
    ) {
      last.text += f.text;
      last.count++;
      last.end = row.time;
    } else
      groups.push({
        row,
        text: f.type === "TOKEN" ? f.text : "",
        count: 1,
        end: row.time,
      });
  }
  const snaps = rows
    .map((r) => r.frame)
    .filter((f) => f.type === "CONTEXT_SNAPSHOT");
  const selected = ctx || snaps.at(-1)?.context_id || "",
    series = snaps.filter((s) => s.context_id === selected),
    pos =
      history < 0 ? series.length - 1 : Math.min(history, series.length - 1);
  const jump = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "nearest" });
    el?.animate(
      [{ background: "#f8d57e" }, { background: "transparent" }],
      1200,
    );
  };
  return (
    <main>
      <header>
        <h1>Agent console</h1>
        <strong>{status}</strong>
      </header>
      <section>
        <article>
          <h2>Conversation</h2>
          {prompts.map((s, i) => (
            <p key={i} className="prompt">
              {s}
            </p>
          ))}
          {groups.map(({ row: { frame: f }, text }) =>
            f.type === "TOKEN" ? (
              <span key={f.seq} id={"chat" + f.seq}>
                {text}
              </span>
            ) : f.type === "TOOL_CALL" ? (
              <details open key={f.seq} id={"chat" + f.seq}>
                <summary onClick={() => jump("trace" + f.seq)}>
                  {f.tool_name} ·{" "}
                  {results.has(f.call_id) ? "Complete" : "Waiting"}
                </summary>
                <pre>
                  {JSON.stringify(f.args, null, 2)}
                  {"\n"}
                  {JSON.stringify(results.get(f.call_id), null, 2)}
                </pre>
              </details>
            ) : f.type === "STREAM_END" ? (
              <hr key={f.seq} />
            ) : f.type === "ERROR" ? (
              <p key={f.seq}>{f.message}</p>
            ) : null,
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim() || socket.current?.readyState !== 1) return;
              awaiting.current.clear();
              offset.current += orderRef.current.received;
              orderRef.current = new OrderedBuffer<Frame>();
              socket.current.send(
                JSON.stringify({ type: "USER_MESSAGE", content: draft }),
              );
              active.current = true;
              lastProgress.current = Date.now();
              setPrompts((x) => [...x, draft]);
              setDraft("");
            }}
          >
            <input
              aria-label="Message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message the agent"
            />
            <button disabled={status !== "Connected" || !draft.trim()}>
              Send
            </button>
          </form>
        </article>
        <aside>
          <details open>
            <summary>Agent trace</summary>
            <input
              aria-label="Search trace"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search events"
            />
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {[
                "All",
                "TOKEN",
                "TOOL_CALL",
                "TOOL_RESULT",
                "PING",
                "CONTEXT_SNAPSHOT",
                "ERROR",
                "STREAM_END",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <div className="scroll">
              {groups.map(({ row: { frame: f, time }, text, count, end }) => {
                const label =
                  f.type === "TOKEN"
                    ? "Streamed " +
                      count +
                      " tokens (" +
                      ((end - time) / 1000).toFixed(1) +
                      "s)"
                    : f.type === "PING"
                      ? "PING → PONG"
                      : f.type;
                const detail =
                  "call_id" in f
                    ? f.call_id
                    : "context_id" in f
                      ? f.context_id
                      : "";
                if (
                  (type !== "All" && type !== f.type) ||
                  !(label + detail + text)
                    .toLowerCase()
                    .includes(filter.toLowerCase())
                )
                  return null;
                return (
                  <details id={"trace" + f.seq} key={f.seq}>
                    <summary
                      onClick={() =>
                        jump(
                          "chat" +
                            (f.type === "TOOL_RESULT"
                              ? rows.find(
                                  (r) =>
                                    r.frame.type === "TOOL_CALL" &&
                                    r.frame.call_id === f.call_id,
                                )?.frame.seq
                              : f.seq),
                        )
                      }
                    >
                      #{f.seq} {label} {detail}
                    </summary>
                    <pre>{text || detail || f.type}</pre>
                  </details>
                );
              })}
            </div>
          </details>
          <h2>Context inspector</h2>
          {series[pos] && (
            <>
              <select
                aria-label="Context"
                value={selected}
                onChange={(e) => {
                  setCtx(e.target.value);
                  setHistory(-1);
                }}
              >
                {Array.from(new Set(snaps.map((x) => x.context_id))).map(
                  (k) => (
                    <option key={k}>{k}</option>
                  ),
                )}
              </select>
              <label>
                {" "}
                Snapshot {pos + 1}/{series.length}
                <input
                  type="range"
                  min="0"
                  max={series.length - 1}
                  value={pos}
                  onChange={(e) => setHistory(+e.target.value)}
                />
              </label>
              <Tree
                label="Context data"
                value={series[pos].data}
                previous={series[pos - 1]?.data}
              />
            </>
          )}
          <h2>Connection events</h2>
          {notices.slice(-4).map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </aside>
      </section>
    </main>
  );
}
