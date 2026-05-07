import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { invokeMcpTool } from '../utils/mcp';

export function buildBranchName(pattern: string, workItemId: string, slug: string): string {
  return pattern
    .replace('{workItemId}', workItemId)
    .replace('{slug}', slug || `task-${workItemId}`);
}

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  _assembler: ContextAssembler
): Promise<StageResult> {
  const branchName = buildBranchName(config.branchPattern, state.taskId, state.selectedTaskSlug ?? `task-${state.taskId}`);

  const mcpCalls = [];
  const update = await invokeMcpTool(
    'ado-remote-mcp.update_work_item',
    {
      id: state.taskId,
      state: 'In Progress',
      assignToCurrentUser: true
    },
    token
  );

  mcpCalls.push(update.mcpLog);

  return {
    success: true,
    output: [
      `Branch to create: ${branchName}`,
      `Run: git checkout -b ${branchName}`,
      'Updated ADO task state to In Progress and assigned to current user.'
    ].join('\n'),
    tokenUsage: { input: 0, output: 0 },
    mcpCalls,
    branchName
  };
}
