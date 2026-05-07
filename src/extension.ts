import * as vscode from 'vscode';
import { AuditLogger } from './auditLogger';
import { loadConfig, logAvailableModels, logAvailableTools, preloadRepositoryContext } from './config';
import { ContextAssembler } from './contextAssembler';
import { runPipeline, resumePipeline } from './orchestrator';
import { registerDashboardCommand } from './dashboard/provider';
import { registerApprovalCommands } from './stages/humanApproval';
import { registerPrCommands } from './stages/prPrep';
import { getOutputChannel } from './output';

interface StoryCommand {
  storyId: string;
  mode: 'full-pipeline' | 'plan-only';
}

interface ResumeCommand {
  storyId: string;
  taskId: string;
}

function parseStoryCommand(prompt: string): StoryCommand | null {
  const match = prompt.trim().match(/^(\d+)\s+mode\s+(full-pipeline|plan-only)$/i);
  if (!match) {
    return null;
  }
  return {
    storyId: match[1],
    mode: match[2] === 'plan-only' ? 'plan-only' : 'full-pipeline'
  };
}

function parseResumeCommand(prompt: string): ResumeCommand | null {
  const match = prompt.trim().match(/^(\d+)\s+(\d+)$/);
  if (!match) {
    return null;
  }
  return { storyId: match[1], taskId: match[2] };
}

async function showStatus(
  storyId: string,
  stream: vscode.ChatResponseStream,
  context: vscode.ExtensionContext,
  auditLogger: AuditLogger
): Promise<void> {
  const stateUri = vscode.Uri.joinPath(context.globalStorageUri, storyId, 'state.json');

  let stateText = '';
  try {
    const bytes = await vscode.workspace.fs.readFile(stateUri);
    const state = JSON.parse(Buffer.from(bytes).toString('utf8')) as {
      currentStage: string;
      halted: boolean;
      haltReason?: string;
      taskId?: string;
    };

    stateText = [
      `Story: ${storyId}`,
      `Current stage: ${state.currentStage}`,
      `Task: ${state.taskId ?? '(unassigned)'}`,
      `Halted: ${state.halted ? 'yes' : 'no'}`,
      state.haltReason ? `Halt reason: ${state.haltReason}` : ''
    ].filter(Boolean).join('\n');
  } catch {
    stateText = `No persisted pipeline state found for story ${storyId}.`;
  }

  const storyAudit = await auditLogger.getStoryAudit(storyId);
  const totalTokens = Object.values(storyAudit)
    .flat()
    .reduce((sum, entry) => sum + entry.inputTokens + entry.outputTokens, 0);

  stream.markdown(`${stateText}\nTotal audited tokens: ${totalTokens}`);
}

function registerLessonCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('alta.logLesson', async () => {
      const lesson = await vscode.window.showInputBox({
        prompt: 'Enter a lesson learned to append to .alta/lessons.md'
      });

      if (!lesson?.trim()) {
        return;
      }

      const root = vscode.workspace.workspaceFolders?.[0]?.uri;
      if (!root) {
        vscode.window.showWarningMessage('No workspace is open.');
        return;
      }

      const lessonsUri = vscode.Uri.joinPath(root, '.alta', 'lessons.md');
      let existing = '';
      try {
        const bytes = await vscode.workspace.fs.readFile(lessonsUri);
        existing = Buffer.from(bytes).toString('utf8').trimEnd();
      } catch {
        await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, '.alta'));
      }

      const next = `${existing}${existing ? '\n' : ''}- ${new Date().toISOString()} | ${lesson.trim()}\n`;
      await vscode.workspace.fs.writeFile(lessonsUri, Buffer.from(next, 'utf8'));
      vscode.window.showInformationMessage('Alta lesson logged.');
    })
  );
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = getOutputChannel();
  context.subscriptions.push(output);

  const config = await loadConfig(output);
  await preloadRepositoryContext(config, output);
  await logAvailableModels(output, config);
  logAvailableTools(output);

  const assembler = new ContextAssembler(config);
  const auditLogger = new AuditLogger(context.globalStorageUri);

  const participant = vscode.chat.createChatParticipant('alta.orchestrator', async (request, _chatContext, stream, token) => {
    const command = request.command;

    if (command === 'story') {
      const parsed = parseStoryCommand(request.prompt);
      if (!parsed) {
        stream.markdown('Usage: @alta /story <WORK_ITEM_ID> mode full-pipeline or mode plan-only');
        return;
      }

      await runPipeline(parsed.storyId, parsed.mode, stream, token, context, config, assembler, auditLogger);
      return;
    }

    if (command === 'resume') {
      const parsed = parseResumeCommand(request.prompt);
      if (!parsed) {
        stream.markdown('Usage: @alta /resume <storyId> <taskId>');
        return;
      }

      await resumePipeline(parsed.storyId, parsed.taskId, stream, token, context, config, assembler, auditLogger);
      return;
    }

    if (command === 'dashboard') {
      await vscode.commands.executeCommand('alta.openDashboard');
      return;
    }

    if (command === 'status') {
      const storyId = request.prompt.trim();
      if (!storyId) {
        stream.markdown('Usage: @alta /status <storyId>');
        return;
      }
      await showStatus(storyId, stream, context, auditLogger);
      return;
    }

    stream.markdown([
      '**Alta — Story Orchestrator**',
      '',
      'Commands:',
      '- @alta /story <ID> mode full-pipeline',
      '- @alta /story <ID> mode plan-only',
      '- @alta /resume <storyId> <taskId>',
      '- @alta /status <storyId>',
      '- @alta /dashboard'
    ].join('\n'));
  });

  context.subscriptions.push(participant);

  registerDashboardCommand(context, auditLogger);
  registerLessonCommand(context);
  registerApprovalCommands(context);
  registerPrCommands(context);
}

export function deactivate(): void {}
