import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { runCommand } from '../utils/terminal';

function mapCheckName(command: string): string {
  const normalized = command.toLowerCase();
  if (normalized.includes('build')) {
    return 'build';
  }
  if (normalized.includes('test')) {
    return 'test';
  }
  if (normalized.includes('lint') || normalized.includes('format')) {
    return 'lint';
  }
  if (normalized.includes('typecheck') || normalized.includes('tsc')) {
    return 'typecheck';
  }
  return command;
}

export async function run(
  _state: PipelineState,
  _stream: vscode.ChatResponseStream,
  _token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  _assembler: ContextAssembler
): Promise<StageResult> {
  const checks: Record<string, boolean> = {};
  const logs: string[] = [];

  for (const command of config.verification.commands) {
    const result = await runCommand(command);
    const checkName = mapCheckName(command);
    checks[checkName] = result.exitCode === 0;

    logs.push([
      `Command: ${command}`,
      `Exit: ${result.exitCode}`,
      'STDOUT:',
      result.stdout.trim() || '(empty)',
      'STDERR:',
      result.stderr.trim() || '(empty)'
    ].join('\n'));

    if (result.exitCode !== 0) {
      return {
        success: false,
        output: logs.join('\n\n---\n\n'),
        tokenUsage: { input: 0, output: 0 },
        mcpCalls: [],
        verificationChecks: checks
      };
    }
  }

  return {
    success: true,
    output: logs.join('\n\n---\n\n'),
    tokenUsage: { input: 0, output: 0 },
    mcpCalls: [],
    verificationChecks: checks
  };
}
