# Skills

Agent skills that I made.

| Skill | What it does |
| --- | --- |
| [summarize-pr](skills/summarize-pr/SKILL.md) | Builds a simplified overview of a pull request, so that a reviewer can check the direction of the PR without reading all of its code. In Claude Code, it publishes the overview as a Claude Artifact. In other agents, it opens the overview as a local HTML page. |
| [video-from-e2e](skills/video-from-e2e/SKILL.md) | Turns a Playwright end-to-end test into a demo video of the real UI in motion: the test runs at a person's pace while it is recorded, then the recording is composed into a 1080p video with laptop and phone frames, a calm camera and a title per step. |

## Install

```
npx skills add MeLlamoPablo/skills -g
```

It asks which agents to install the skills into.

## Update

```
npx skills update -g
```

Each skill checks for updates each time it runs, and tells you when one is available.

## Requirements

`summarize-pr` needs `gh` (signed in), `jq` and Node.js. To check its charts, it also needs Chrome and `puppeteer-core`, which the skill installs the first time.

`video-from-e2e` needs Node.js, Python 3, `ffmpeg`, and a project whose Playwright tests run on Chromium. It uses the project's own Playwright.
