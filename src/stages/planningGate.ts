import * as vscode from 'vscode';
import { AltaConfig, PipelineState, StageResult } from '../models';
import { ContextAssembler } from '../contextAssembler';
import { resolveModelByFamily } from '../config';
import { sendAndCount } from '../sendAndCount';
import { runJudge } from '../judge';
import { getOutputChannel } from '../output';

export async function run(
  state: PipelineState,
  _stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  _context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler
): Promise<StageResult> {
  const stageConfig = config.stages.planningGate;
  const model = await resolveModelByFamily(stageConfig.model, stageConfig.fallbackModel, getOutputChannel());

  const combinedContext = await assembler.buildStageContext('planningGate', state.storyId, []);
  const priorSummaries = await assembler.getPriorTaskSummaries(state.storyId);
  const lessons = await assembler.getLessonsLearned();

  const prompt = [
    combinedContext,
    '# Story and Task',
    `Story ID: ${state.storyId}`,
    `Task ID: ${state.taskId}`,
    `Task Title: ${state.selectedTaskTitle ?? '(unknown)'}`,
    '# Prior Task Summaries',
    JSON.stringify(priorSummaries, null, 2),
    '# Lessons Learned',
    lessons || '(none)',
    'Produce an implementation plan including:',
    '- files to create',
    '- files to modify',
    '- algorithm approach',
    '- verification strategy'
  ].join('\n\n');

  const response = await sendAndCount(
    model,
    [vscode.LanguageModelChatMessage.User(prompt)],
    {},
    null,
    token
  );

  const judgeInput = [
    'Evaluate this proposed implementation plan.',
    response.responseText
  ].join('\n\n');

  const judge = await runJudge(judgeInput, config, assembler, token);
  const passed = judge.verdict.verdict === 'PASS' && judge.verdict.confidence >= stageConfig.judgeThreshold;

  return {
    success: passed,
    output: response.responseText,
    tokenUsage: {
      input: response.inputTokens + judge.tokenUsage.input,
      output: response.outputTokens + judge.tokenUsage.output
    },
    mcpCalls: [],
    judgeVerdict: judge.verdict
  };
}
