import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult, TaskSummary } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { invokeMcpTool } from '../utils/mcp';

const pendingPrActions = new Map<string, (choice: 'CREATE' | 'EDIT') => void>();

export function registerPrCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('alta.createPr', async (id: string) => {
      const resolve = pendingPrActions.get(id);
      if (resolve) {
        resolve('CREATE');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('alta.editPr', async (id: string) => {
      const resolve = pendingPrActions.get(id);
      if (resolve) {
        resolve('EDIT');
      }
    })
  );
}

function extractModuleFromBranch(branchName: string | undefined): string {
  if (!branchName) {
    return 'story';
  }
  const parts = branchName.split('/');
  return parts[0] || 'story';
}

export async function run(
  state: PipelineState,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  _config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const moduleName = extractModuleFromBranch(state.branchName);
  const title = `feat(${moduleName}): ${state.selectedTaskTitle ?? `Task ${state.taskId}`}`;

  const files = state.changedFiles ?? [];
  const tokenTotal = state.stageHistory.reduce((sum, item) => sum + item.inputTokens + item.outputTokens, 0);
  const judge = state.lastJudgeVerdict;

  const body = [
    `## Story\n${state.storyId}`,
    `## Task\n${state.taskId} - ${state.selectedTaskTitle ?? '(unknown)'}`,
    `## Plan Summary\n${state.approvedPlan ?? '(none)'}`,
    `## Files Changed\n${files.length ? files.map(f => `- ${f.path} (${f.lineCount} lines)`).join('\n') : '- (none)'}`,
    `## Verification Evidence\n${state.verificationOutput ?? '(none)'}`,
    `## Judge Verdict\n${judge ? `${judge.verdict} (${judge.confidence}) - ${judge.notes}` : '(none)'}`,
    `## Token Total\n${tokenTotal}`
  ].join('\n\n');

  stream.markdown(`## PR Draft\n\n### Title\n${title}\n\n### Body\n${body}`);

  const actionId = `${state.storyId}-${state.taskId}-${Date.now()}`;
  stream.button(new vscode.ChatResponseCommandButtonPart(
    { command: 'alta.createPr', title: 'Create PR', arguments: [actionId] }
  ) as unknown as vscode.Command);
  stream.button(new vscode.ChatResponseCommandButtonPart(
    { command: 'alta.editPr', title: 'Edit First', arguments: [actionId] }
  ) as unknown as vscode.Command);

  const choice = await new Promise<'CREATE' | 'EDIT'>(resolve => {
    pendingPrActions.set(actionId, resolve);
    token.onCancellationRequested(() => resolve('EDIT'));
  });

  pendingPrActions.delete(actionId);

  if (choice === 'EDIT') {
    return {
      success: false,
      output: 'User chose to edit before creating PR.',
      tokenUsage: { input: 0, output: 0 },
      mcpCalls: []
    };
  }

  const pr = await invokeMcpTool('ado-remote-mcp.create_pull_request', {
    title,
    description: body,
    sourceBranch: state.branchName,
    targetBranch: 'develop',
    workItemId: state.taskId
  }, token);

  const summary: TaskSummary = {
    taskId: state.taskId,
    title: state.selectedTaskTitle ?? `Task ${state.taskId}`,
    filesCreated: files.map(f => f.path),
    filesModified: files.map(f => f.path),
    planSummary: state.approvedPlan ?? '',
    decisions: [`PR created from ${state.branchName ?? '(unknown branch)'}`],
    completedAt: new Date().toISOString()
  };

  await assembler.writeTaskSummary(state.storyId, summary);

  let prNumber = 0;
  const resultText = (() => {
    if (typeof pr.result === 'string') {
      return pr.result;
    }
    try {
      return JSON.stringify(pr.result, null, 2);
    } catch {
      return String(pr.result);
    }
  })();

  const match = resultText.match(/"?(prNumber|pullRequestId|id)"?\s*[:=]\s*"?(\d+)"?/i);
  if (match?.[2]) {
    prNumber = Number(match[2]);
  }

  return {
    success: true,
    output: `PR creation requested.\n${resultText}`,
    tokenUsage: { input: 0, output: 0 },
    mcpCalls: [pr.mcpLog],
    prNumber
  };
}
