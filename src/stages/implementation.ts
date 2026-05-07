import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { resolveModelByFamily } from '../config';
import { sendAndCount } from '../sendAndCount';
import { getOutputChannel } from '../output';

interface ParsedFileBlock {
  path: string;
  content: string;
}

function parseFileBlocks(response: string): ParsedFileBlock[] {
  const blocks: ParsedFileBlock[] = [];
  const regex = /### FILE:\s*(.+)\n```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(response)) !== null) {
    blocks.push({ path: match[1].trim(), content: match[2] });
  }

  return blocks;
}

function countLines(content: string): number {
  return content.split('\n').length;
}

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const stageConfig = config.stages.implementation;
  const model = await resolveModelByFamily(stageConfig.model, stageConfig.fallbackModel, getOutputChannel());

  const plannedFiles = (state.approvedPlan ?? '')
    .split('\n')
    .filter(line => line.toLowerCase().includes('file'))
    .map(line => line.replace(/^[-*\s]+/, '').trim());

  const contextText = await assembler.buildStageContext('implementation', state.storyId, plannedFiles);
  const matchedInstructions = await assembler.getInstructionsForFiles(plannedFiles);

  const prompt = [
    contextText,
    '# Approved Plan',
    state.approvedPlan ?? '(none)',
    '# Additional Domain Instructions',
    matchedInstructions || '(none)',
    '# Previous Verification Failures',
    state.verificationOutput ?? '(none)',
    'Generate implementation output with one or more blocks using this exact format:',
    '### FILE: relative/path.ext',
    '```language',
    '<full file content>',
    '```'
  ].join('\n\n');

  const response = await sendAndCount(model, [vscode.LanguageModelChatMessage.User(prompt)], {}, null, token);
  const files = parseFileBlocks(response.responseText);

  if (files.length === 0) {
    return {
      success: false,
      output: 'Implementation response did not contain any parseable file blocks.',
      tokenUsage: { input: response.inputTokens, output: response.outputTokens },
      mcpCalls: []
    };
  }

  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    return {
      success: false,
      output: 'No workspace folder is open.',
      tokenUsage: { input: response.inputTokens, output: response.outputTokens },
      mcpCalls: []
    };
  }

  const changedFiles: Array<{ path: string; lineCount: number }> = [];
  for (const file of files) {
    const pathParts = file.path.split('/').filter(Boolean);
    const fileUri = vscode.Uri.joinPath(root, ...pathParts);
    const parentPath = pathParts.slice(0, -1);
    if (parentPath.length > 0) {
      await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, ...parentPath));
    }

    await vscode.workspace.fs.writeFile(fileUri, Buffer.from(file.content, 'utf8'));
    changedFiles.push({ path: file.path, lineCount: countLines(file.content) });
  }

  const output = [
    'Wrote implementation files:',
    ...changedFiles.map(f => `- ${f.path} (${f.lineCount} lines)`)
  ].join('\n');

  return {
    success: true,
    output,
    tokenUsage: { input: response.inputTokens, output: response.outputTokens },
    mcpCalls: [],
    files: changedFiles
  };
}
