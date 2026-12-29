# packages/live-updates

`@meeplewall/live-updates`: server-sent events, both ends. `ChangeHub` (`./change-hub`) shares one source of announced changes among every open stream and reopens it when it is lost. `LiveStreams` (`./streams`) answers a request with a stream and owns its limits, its heartbeat and its end. `openLiveConnection` (`./connection`) is the browser's end: it reconnects, and lets go while the tab is hidden.

## Rules

- **A message is the whole status, never a difference.** Each connection starts with the status as it stands, so a reconnect, a lost change or a missed message needs no replay and no message id.
- **A change only says "read again".** The stream reads the status itself, at most once a second, and sends it when it differs from the last one sent. Every stream also reads every 15 seconds, for a change nobody announced.
- **Only the server says `done`,** once the status can no longer change. Any other end (a deploy, the 10 minute limit, a lost network) makes the browser connect again.
- **The heartbeat is an event, not a comment,** since a page cannot see a comment, and the browser gives up on a stream that goes quiet.
- **A caller keeps a fallback.** A stream can be refused or blocked, so the page polls while `onConnected` has not said true.
- **No domain code, no database, no React, no SDK.** The hub takes a `listen` function and the streams a `read` function. `./connection` runs in the browser, so it imports nothing.
- **Never read `process.env`.**
