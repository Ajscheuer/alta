import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { writeWorkspaceFile, workspaceFileExists, readWorkspaceFile } from '../utils/files';

const pendingApprovals = new Map<string, (decision: 'APPROVED' | 'REJECTED') => void>();

export function registerApprovalCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('alta.approve', async (approvalId: string) => {
      const resolve = pendingApprovals.get(approvalId);
      if (resolve) {
        resolve('APPROVED');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('alta.reject', async (approvalId: string) => {
      const resolve = pendingApprovals.get(approvalId);
      if (resolve) {
        resolve('REJECTED');
      }
    })
  );
}

function totalTokens(state: PipelineState): number {
  return state.stageHistory.reduce((sum, stage) => sum + stage.inputTokens + stage.outputTokens, 0);
}

async function appendLesson(storyId: string, taskId: string, critique: string): Promise<void> {
  const line = `- ${new Date().toISOString()} | story=${storyId} task=${taskId} | ${critique}`;

  if (!(await workspaceFileExists('.alta/lessons.md'))) {
    await writeWorkspaceFile('.alta/lessons.md', `${line}\n`);
    return;
  }

  const existing = await readWorkspaceFile('.alta/lessons.md');
  const next = `${existing.trimEnd()}\n${line}\n`;
  await writeWorkspaceFile('.alta/lessons.md', next);
}

export async function run(
  state: PipelineState,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  _config: AltaConfig,
  _assembler: ContextAssembler
): Promise<StageResult> {
  const changedFiles = state.changedFiles ?? [];
  const verificationSummary = state.stageHistory.find(s => s.stage === 'verification')?.verificationChecks ?? {};
  const verdict = state.lastJudgeVerdict;

  stream.markdown([
    '## Human Approval',
    '',
    '### Plan Summary',
    state.approvedPlan ?? '(none)',
    '',
    '### Files Changed',
    changedFiles.length ? changedFiles.map(f => `- ${f.path} (${f.lineCount} lines)`).join('\n') : '- (none)',
    '',
    '### Verification Results',
    Object.keys(verificationSummary).length
      ? Object.entries(verificationSummary).map(([k, v]) => `- ${k}: ${v ? 'PASS' : 'FAIL'}`).join('\n')
      : '- (none)',
    '',
    '### Judge Verdict',
    verdict ? `- ${verdict.verdict} (${verdict.confidence})\n- ${verdict.notes}` : '- (none)',
    '',
    `### Total Tokens\n${totalTokens(state)}`
  ].join('\n'));

  const approvalId = `${state.storyId}-${state.taskId}-${Date.now()}`;
  stream.button(new vscode.ChatResponseCommandButtonPart(
    { command: 'alta.approve', title: 'Approve', arguments: [approvalId] }
  ) as unknown as vscode.Command);
  stream.button(new vscode.ChatResponseCommandButtonPart(
    { command: 'alta.reject', title: 'Reject', arguments: [approvalId] }
  ) as unknown as vscode.Command);

  const decision = await new Promise<'APPROVED' | 'REJECTED'>(resolve => {
    pendingApprovals.set(approvalId, resolve);
    token.onCancellationRequested(() => resolve('REJECTED'));
  });

  pendingApprovals.delete(approvalId);

  if (decision === 'APPROVED') {
    return {
      success: true,
      output: 'Human approval received.',
      tokenUsage: { input: 0, output: 0 },
      mcpCalls: [],
      decision
    };
  }

  const critique = await vscode.window.showInputBox({
    prompt: 'Alta rejection critique',
    placeHolder: 'Describe what should change before approval.'
  });

  await appendLesson(state.storyId, state.taskId, critique?.trim() || 'No critique provided.');

  return {
    success: false,
    output: 'Human rejected the output and critique was appended to .alta/lessons.md.',
    tokenUsage: { input: 0, output: 0 },
    mcpCalls: [],
    decision
  };
}
