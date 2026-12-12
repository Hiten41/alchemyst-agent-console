# Engineering decisions

## Ordering and recovery

A Map indexed by sequence number is sufficient because the next admissible key is known. Inserting a future frame takes expected constant time. After an insertion, draining contiguous frames costs time proportional to the number actually released. A second arrival for a pending key is ignored. A frame at or below the receive cursor can also be discarded. A missing number deliberately prevents publishing subsequent frames out of order.

React owns the visible transcript, while refs hold connection and protocol bookkeeping. There are two cursor positions. The ordering buffer advances as frames enter the render queue. A layout effect advances the committed cursor after the DOM update. The first message after connecting requests replay after that committed position. The existing buffer and transcript survive reconnects, so replayed frames already queued locally do not duplicate tokens. Reconnect delay starts at 500 ms and doubles after unsuccessful attempts up to ten seconds.

Heartbeats are time-sensitive and independent of token ordering. The receiver echoes the challenge immediately, including an empty string. Tool acknowledgments depend on rendering. A pending card is committed before the layout effect sends its acknowledgment. There is still a race if the server times out while an earlier sequence is missing, or if the connection closes between the acknowledgment and delivery. A production protocol should allow idempotent acknowledgments and expose the server's outstanding call IDs on resume.

## Rendering and context

Each token run and each tool card retains its first sequence number as a React key. A call starts a new block below the preceding text. Its result updates the existing card by call ID. The design preserves preceding text during interruptions. Results of arbitrary height can still expand their own card. Grouping contiguous tokens keeps the number of trace elements lower than the number of frames.

Snapshots stay in arrival history and are indexed by context ID in the inspector. The tree creates children only when expanded, showing thirty keys at a time. Changes to scalar values and removed keys remain visible against the immediately preceding snapshot. Expanding a node still enumerates its keys; a pathological single object containing hundreds of thousands of keys would warrant doing enumeration in a worker.

## Scale and protocol limits

For fifty streams I would maintain independent indexed stores, subscribe each panel to its own stream, and virtualize offscreen trace rows. The current design retains the session in memory and derives display groups from the event history. A hundredfold increase in output length would call for chunked text storage, incremental search indexing and spill-to-disk archival. A retention policy would also need to preserve a usable checkpoint and the call IDs of in-flight tools.

The supplied server replays recorded events. Its handleResume implementation explicitly does not restart an aborted generation script. A client can recover all emitted events; it cannot recover tokens the server never generated. Real continuation needs a server-side checkpoint or continued generation while the transport disconnects.

## Multiple turns and stalled delivery

The mock server resets its sequence and history on every USER_MESSAGE. Carrying the previous receive cursor into a new turn discarded valid calls as duplicates. Each new turn now gets a fresh ordering buffer. A cumulative offset preserves unique React keys for earlier turns. RESUME subtracts that offset to send a cursor in the current turn's numbering.

A missing final frame produces no visible sequence gap. During an active turn, a second without progress triggers a replay request. An explicit gap gets a shorter 350 ms timer. The mock server records calls before simulated latency and installs its acknowledgment listener after the delay. A replay can therefore reach the UI before that listener exists. A late duplicate of a still-pending call can retry the acknowledgment without creating another card. This race can produce an unexpected acknowledgment in the log. The server lacks an acknowledgment receipt, so the client cannot prove exactly-once delivery.
