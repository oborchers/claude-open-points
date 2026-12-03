# Open Points

A small, read-only Claude Code mod for a local `aos-wait` register. It shows the number of open questions above the prompt. The band stays silent when no question needs an answer. It does not answer, claim, close or change points.

## Install

In Claude Code:

```text
/plugin install open-points --marketplace oborchers/claude-open-points
```

Restart Claude Code after installation to load the mod in a fresh session. The source remains this repository; no separate catalog publication is needed.

## Load locally

Requires Claude Code with hooks modules (the `claude-code` engine interface), and `aos-wait` on PATH. This uses the same mod interface as gh-status, rather than a shell hook that writes into the conversation.

```sh
claude --plugin-dir /path/to/claude-open-points
```

To load alongside gh-status, without installing either plugin:

```sh
claude --plugin-dir /path/to/claude-open-points --plugin-dir /path/to/claude-gh-status
```

Run `/open-points` to open the panel. `/open-points all` and `/open-points own` set its scope directly. Select a question to see its complete text, choices and answer location. Buttons support keyboard focus and Enter.

| Key in the panel | Action |
| --- | --- |
| `a` | Toggle this session / all sessions |
| `r` | Refresh now |
| `b` | Return from details |
| `n` / `p` | Next / previous page |

The default scope is the current Herdr session. The chief session defaults to all sessions. Identity comes from the caller's `HERDR_PANE_ID` matched against `herdr agent list`, as in the wait hook. Outside Herdr, or if identity cannot be resolved, the panel says so and offers `a` to show all points. It never guesses from the focused pane.

The panel asks for 60% of the terminal width, at least 72 columns, and 36 rows. Claude Code clamps it to the available room, and a width you drag it to wins. Five points appear per page, with space between questions. In all-sessions mode each session has its own heading and group. Questions wrap in full instead of being cut off. The label (or ID) opens details, including choices and where to answer. Deadlines appear only when set, in local time. Long content uses the panel's scrolling.

## Data and failure behavior

The only register command is `aos-wait list --json`. Claude Code watches the register file for changes and triggers a new read after a 150 ms debounce. This is local file notification, with no network traffic and no model call. A 60-second read remains as a fallback in interactive sessions. It also reads on panel opening or refresh, with a five-second timeout and no overlapping reads. Only `state: open` is displayed. Open points come first, oldest first within each session group. Points marked `in_progress` appear at the end and do not increase the number needing an answer. Answered and closed points are omitted. An unknown session identity is retried on the next read. Opening the panel and starting a session never wait for the data command.

A missing command, failed read or invalid response produces one short notice. With an earlier successful read, one transient failure keeps the last data. After two consecutive failures the panel explicitly marks that data as the last read state, and the band shows the problem instead of a current count. A successful read clears the warning. Individual malformed points are omitted with their unreadable count; readable points stay visible. No register text is passed to the model, a shell command, or an external service. No persistent register cache is written by this plugin. The prompt band composes with other mods, including gh-status.

## Development

```sh
claude --plugin-dir .
tsc -p .
claude plugin test .
claude plugin validate .
```

The engine writes its type declarations under the ignored `.claude-plugin/types/` directory when it loads the mod from its local folder. Tests use the engine's own `claude-code/testing` runner. Fixtures contain invented data only. There are no runtime dependencies to install.
