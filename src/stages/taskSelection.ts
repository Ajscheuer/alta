import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { resolveModelByFamily } from '../config';
import { sendAndCount } from '../sendAndCount';
import { getOutputChannel } from '../output';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function parseTaskSelection(text: string): { taskId: string; taskTitle: string; rationale: string } {
  const taskIdMatch = text.match(/task\s*id\s*[:=]\s*(\d+)/i) ?? text.match(/\b(\d{3,})\b/);
  const titleMatch = text.match(/task\s*title\s*[:=]\s*(.+)/i);
  const rationaleMatch = text.match(/rationale\s*[:=]\s*([\s\S]+)/i);

  return {
    taskId: taskIdMatch?.[1] ?? '',
    taskTitle: titleMatch?.[1]?.trim() ?? `Task ${taskIdMatch?.[1] ?? 'unknown'}`,
    rationale: rationaleMatch?.[1]?.trim() ?? text
  };
}

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const baseline = await assembler.getBaselineContext();
  const stagePrompt = await assembler.getStagePrompt('taskSelection');
  const modelConfig = config.stages.taskSelection;
  const model = await resolveModelByFamily(modelConfig.model, modelConfig.fallbackModel, getOutputChannel());

  const selectionPrompt = [
    'Rank tasks by blocked status, dependency order, and complexity.',
    'Pick exactly one next unblocked task.',
    'Return plain text with lines:',
    'Task ID: <id>',
    'Task Title: <title>',
    'Rationale: <why>',
    '',
    'Intake summary:',
    state.intakeOutput ?? '(none)'
  ].join('\n');

  const messages = [
    vscode.LanguageModelChatMessage.User(`${baseline}\n\n${stagePrompt}`),
    vscode.LanguageModelChatMessage.User(selectionPrompt)
  ];

  const response = await sendAndCount(model, messages, {}, null, token);
  const parsed = parseTaskSelection(response.responseText);

  if (!parsed.taskId) {
    return {
      success: false,
      output: `Failed to parse selected task from model output:\n\n${response.responseText}`,
      tokenUsage: { input: response.inputTokens, output: response.outputTokens },
      mcpCalls: []
    };
  }

  return {
    success: true,
    output: response.responseText,
    tokenUsage: { input: response.inputTokens, output: response.outputTokens },
    mcpCalls: [],
    taskId: parsed.taskId,
    taskTitle: parsed.taskTitle,
    taskSlug: slugify(parsed.taskTitle)
  };
}
