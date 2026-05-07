import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { runJudge } from '../judge';
import { getGitDiff } from '../utils/files';

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const diff = await getGitDiff();

  const input = [
    '# Approved Plan',
    state.approvedPlan ?? '(none)',
    '# Verification Output',
    state.verificationOutput ?? '(none)',
    '# Git Diff',
    diff || '(no diff)'
  ].join('\n\n');

  const judged = await runJudge(input, config, assembler, token);
  const success = judged.verdict.verdict === 'PASS' && judged.verdict.confidence >= config.stages.judgeReview.judgeThreshold;

  return {
    success,
    output: `Judge verdict: ${judged.verdict.verdict} (${judged.verdict.confidence})\n${judged.verdict.notes}`,
    tokenUsage: judged.tokenUsage,
    mcpCalls: [],
    judgeVerdict: judged.verdict
  };
}
