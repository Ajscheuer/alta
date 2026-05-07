# Alta — Story Orchestrator

Alta is a GitHub Copilot Chat Participant that runs a deterministic multi-stage story delivery pipeline with strict stage gating, auditable execution, MCP-backed task orchestration, and a live dashboard for team visibility.

## Run in development

1. Install dependencies:
   npm install
2. Build:
   npm run compile
3. Press F5 in VS Code to launch an Extension Development Host.

## New project setup

Alta reads its configuration from the project repo, not the extension. To set up a new project:

1. Copy the starter templates into your project repo:
  ```
  cp -r /path/to/alta/templates/.alta /your/project/
  cp -r /path/to/alta/templates/.github /your/project/
  ```
2. Edit `.alta/config.json` with your project name, model preferences, and verification commands.
3. Fill in `.github/copilot-instructions.md` with your project's stack conventions.
4. Edit the prompt files in `.github/prompts/` with your project-specific stage prompts.
5. Add domain-specific instruction files to `.github/instructions/` matching your codebase structure.

The `templates/` folder in this repo contains starter versions of all these files.

## Invoke the orchestrator

- Run full pipeline:
  @alta /story 1042 mode full-pipeline
- Run plan-only:
  @alta /story 1042 mode plan-only
- Resume halted pipeline:
  @alta /resume 1042 1045
- Open dashboard:
  @alta /dashboard

## Audit storage location

Audit files are stored under the extension global storage location (context.globalStorageUri), not in the workspace repository.

## Project configuration

Create and maintain `.alta/config.json` in your project repository. Alta reads stage models, retries, prompt file paths, branch naming, and verification command settings from this file.

## Agent instructions

To add domain skills, create instruction files in `.github/instructions/{name}.instructions.md` and reference them from `.alta/config.json` in the `agents` array.

## Stage prompts

Edit stage prompts in `.github/prompts/{stage}.prompt.md`. Prompt paths are resolved from `.alta/config.json`.

## Lessons learned

When human approval rejects output, critique text is appended automatically to `.alta/lessons.md` and included in future planning context.

## Model families

At startup Alta logs discovered Copilot model families in its output channel and warns for configured families that are unavailable. You can confirm resolved model availability by running:

@alta /status <storyId>
