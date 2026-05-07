import * as vscode from 'vscode';
import { AltaConfig, JudgeVerdict } from './models';
import { ContextAssembler } from './contextAssembler';
import { resolveModelByFamily } from './config';
import { sendAndCount } from './sendAndCount';
import { getOutputChannel } from './output';

function parseJudgeResponse(text: string): JudgeVerdict {
  let verdict: 'PASS' | 'FAIL' = 'FAIL';
  let confidence = 0;
  let notes = 'Judge response unparseable';

  try {
    const maybeJson = JSON.parse(text) as Partial<JudgeVerdict>;
    if (maybeJson.verdict === 'PASS' || maybeJson.verdict === 'FAIL') {
      verdict = maybeJson.verdict;
    }
    if (typeof maybeJson.confidence === 'number') {
      confidence = Math.max(0, Math.min(100, Math.round(maybeJson.confidence)));
    }
    if (typeof maybeJson.notes === 'string' && maybeJson.notes.trim()) {
      notes = maybeJson.notes.trim();
    }
    return { verdict, confidence, notes };
  } catch {
    const verdictMatch = text.match(/verdict\s*[:=]\s*(PASS|FAIL)/i);
    const confidenceMatch = text.match(/confidence\s*[:=]\s*(\d{1,3})/i);
    const notesMatch = text.match(/notes\s*[:=]\s*([\s\S]+)/i);

    if (verdictMatch?.[1]) {
      verdict = verdictMatch[1].toUpperCase() as 'PASS' | 'FAIL';
    }
    if (confidenceMatch?.[1]) {
      confidence = Math.max(0, Math.min(100, Number(confidenceMatch[1])));
    }
    if (notesMatch?.[1]) {
      notes = notesMatch[1].trim();
    }

    return { verdict, confidence, notes };
  }
}

export async function runJudge(
  input: string,
  config: AltaConfig,
  assembler: ContextAssembler,
  token: vscode.CancellationToken
): Promise<{ verdict: JudgeVerdict; tokenUsage: { input: number; output: number } }> {
  const judgeConfig = config.stages.judgeReview;
  const model = await resolveModelByFamily(judgeConfig.model, judgeConfig.fallbackModel, getOutputChannel());

  const judgePrompt = await assembler.getStagePrompt('judgeReview');
  const systemContext = [
    '# Judge Prompt',
    judgePrompt,
    '# Evaluation Input',
    input,
    'Return JSON: {"verdict":"PASS|FAIL","confidence":0-100,"notes":"..."}'
  ].join('\n\n');

  const messages: vscode.LanguageModelChatMessage[] = [
    vscode.LanguageModelChatMessage.User(systemContext)
  ];

  const response = await sendAndCount(model, messages, {}, null, token);
  const parsed = parseJudgeResponse(response.responseText);

  return {
    verdict: parsed,
    tokenUsage: { input: response.inputTokens, output: response.outputTokens }
  };
}
