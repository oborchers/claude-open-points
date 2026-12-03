# Open Points

A small, read-only Claude Code mod for a local `aos-wait` register. It shows the number of open questions above the prompt. The band stays silent when no question needs an answer. It does not answer, claim, close or change points.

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

The list shows five points per page. Each question has a second line for its label (or ID), session, age and deadline. Long list lines are shortened; details preserve the full question and choices and use the panel's scrolling. Narrow windows prioritize the question and identifier.

## Data and failure behavior

The only register command is `aos-wait list --json`. It runs every 15 seconds in interactive sessions, and on panel opening or refresh, with a five-second timeout and no overlapping reads. Open points come first, oldest first. Points marked `in_progress` appear at the end and do not increase the number needing an answer. Answered points without that marker and closed points are omitted.

A missing command, failed read or invalid response produces one short notice. Old data is cleared on failure. No register text is passed to the model, a shell command, or an external service. No persistent register cache is written by this plugin. The prompt band composes with other mods, including gh-status.

## Development

```sh
claude --plugin-dir .
tsc -p .
claude plugin test .
claude plugin validate .
```

The engine writes its type declarations under the ignored `.claude-plugin/types/` directory when it loads the mod from its local folder. Tests use the engine's own `claude-code/testing` runner. Fixtures contain invented data only. There are no runtime dependencies to install.
