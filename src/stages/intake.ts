import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { resolveModelByFamily } from '../config';
import { sendAndCount } from '../sendAndCount';
import { invokeMcpTool } from '../utils/mcp';
import { getOutputChannel } from '../output';

function stringifyToolResult(result: unknown): string {
  if (typeof result === 'string') {
    return result;
  }
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const mcpCalls = [];

  const ado = await invokeMcpTool('ado-remote-mcp.get_work_item', { id: state.storyId }, token);
  mcpCalls.push(ado.mcpLog);

  const storyText = stringifyToolResult(ado.result);
  const titleMatch = storyText.match(/"title"\s*:\s*"([^"]+)"|title\s*[:=]\s*(.+)/i);
  const storyTitle = (titleMatch?.[1] ?? titleMatch?.[2] ?? `Story ${state.storyId}`).trim();

  const architecture = await invokeMcpTool('allata-dataproduct-mcp.search', { query: storyTitle }, token);
  mcpCalls.push(architecture.mcpLog);

  const stagePrompt = await assembler.getStagePrompt('intake');
  const baseline = await assembler.getBaselineContext();
  const modelConfig = config.stages.intake;
  const model = await resolveModelByFamily(modelConfig.model, modelConfig.fallbackModel, getOutputChannel());

  const userPrompt = [
    'Summarize this story intake with structured sections:',
    '1) Story title',
    '2) Acceptance criteria',
    '3) Linked tasks with IDs, titles, status, blockers',
    '',
    'Story payload:',
    storyText,
    '',
    'Architecture context:',
    stringifyToolResult(architecture.result)
  ].join('\n');

  const messages = [
    vscode.LanguageModelChatMessage.User(`${baseline}\n\n${stagePrompt}`),
    vscode.LanguageModelChatMessage.User(userPrompt)
  ];

  const response = await sendAndCount(model, messages, {}, null, token);

  return {
    success: true,
    output: response.responseText,
    tokenUsage: { input: response.inputTokens, output: response.outputTokens },
    mcpCalls
  };
}
