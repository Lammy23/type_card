# Skills in this project

A skill is a folder with a `SKILL.md` in it. Claude Code reads the ones in `.claude/skills/` when a session starts in this project, and follows the one that fits the work. These four guide interface work.

| Skill | From | Licence | Taken |
| --- | --- | --- | --- |
| `frontend-design` | `github.com/anthropics/skills`, `skills/frontend-design`, commit `1780c5e` | Apache 2.0 (`LICENSE.txt` beside it) | 14 November 2026 |
| `emil-design-eng` | `github.com/emilkowalski/skills`, `skills/emil-design-eng`, commit `0f2e23b` | MIT (`LICENSE` beside it) | 14 November 2026 |
| `web-design-guidelines` | `github.com/vercel-labs/agent-skills`, `skills/web-design-guidelines`, commit `1a2c79d` | MIT, as that repository's README states | 14 November 2026 |
| `lammy-10k` | Written here | The project's own | 14 November 2026 |

The first three are copies of the files as published, unchanged. To update one, copy the newer files over it and change the commit in this table.

Two things to know:

- `web-design-guidelines` holds no rules itself. Each time it runs it fetches them from `raw.githubusercontent.com/vercel-labs/web-interface-guidelines`. The copy fetched on 14 November 2026 is kept beside it as `guidelines-snapshot.md`, for working offline and for seeing what changed.
- `emil-design-eng` points at a sibling skill, `choreograph`, for group entrances. That one is not installed.

To have `lammy-10k` in every project and not only this one, copy its folder to `~/.claude/skills/`.
