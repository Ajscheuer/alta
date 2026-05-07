import * as vscode from 'vscode';
import { AuditLogger } from './auditLogger';
import { ContextAssembler } from './contextAssembler';
import { AltaConfig, PipelineState, Stage, StageAuditEntry, StageResult } from './models';
import * as preflight from './stages/preflight';
import * as intake from './stages/intake';
import * as taskSelection from './stages/taskSelection';
import * as branchSetup from './stages/branchSetup';
import * as planningGate from './stages/planningGate';
import * as implementation from './stages/implementation';
import * as verification from './stages/verification';
import * as judgeReview from './stages/judgeReview';
import * as humanApproval from './stages/humanApproval';
import * as prPrep from './stages/prPrep';

interface StageRunner {
  (
    state: PipelineState,
    stream: vscode.ChatResponseStream,
    token: vscode.CancellationToken,
    context: vscode.ExtensionContext,
    config: AltaConfig,
    assembler: ContextAssembler
  ): Promise<StageResult>;
}

function getStateUri(context: vscode.ExtensionContext, storyId: string): vscode.Uri {
  return vscode.Uri.joinPath(context.globalStorageUri, storyId, 'state.json');
}

async function persistState(context: vscode.ExtensionContext, state: PipelineState): Promise<void> {
  const dir = vscode.Uri.joinPath(context.globalStorageUri, state.storyId);
  await vscode.workspace.fs.createDirectory(dir);
  const file = getStateUri(context, state.storyId);
  await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(state, null, 2), 'utf8'));
}

async function readState(context: vscode.ExtensionContext, storyId: string): Promise<PipelineState> {
  const file = getStateUri(context, storyId);
  const bytes = await vscode.workspace.fs.readFile(file);
  return JSON.parse(Buffer.from(bytes).toString('utf8')) as PipelineState;
}

function modelForStage(stage: Stage, config: AltaConfig): string | null {
  switch (stage) {
    case Stage.Intake:
      return config.stages.intake.model;
    case Stage.TaskSelection:
      return config.stages.taskSelection.model;
    case Stage.BranchSetup:
      return config.stages.branchSetup.model;
    case Stage.PlanningGate:
      return config.stages.planningGate.model;
    case Stage.Implementation:
      return config.stages.implementation.model;
    case Stage.JudgeReview:
      return config.stages.judgeReview.model;
    case Stage.PrPrep:
      return config.stages.prPrep.model;
    default:
      return null;
  }
}

function getRunner(stage: Stage): StageRunner {
  switch (stage) {
    case Stage.Preflight:
      return preflight.run;
    case Stage.Intake:
      return intake.run;
    case Stage.TaskSelection:
      return taskSelection.run;
    case Stage.BranchSetup:
      return branchSetup.run;
    case Stage.PlanningGate:
      return planningGate.run;
    case Stage.Implementation:
      return implementation.run;
    case Stage.Verification:
      return verification.run;
    case Stage.JudgeReview:
      return judgeReview.run;
    case Stage.HumanApproval:
      return humanApproval.run;
    case Stage.PrPrep:
      return prPrep.run;
    default:
      throw new Error(`No runner for stage ${stage}`);
  }
}

function makeInitialState(storyId: string, mode: string): PipelineState {
  return {
    storyId,
    taskId: '',
    currentStage: Stage.Preflight,
    mode: mode === 'plan-only' ? 'plan-only' : 'full-pipeline',
    planningRetries: 0,
    implementationRetries: 0,
    selfFixAttempts: 0,
    lastJudgeVerdict: null,
    approvedPlan: null,
    halted: false,
    haltReason: null,
    stageHistory: [],
    startedAt: new Date().toISOString()
  };
}

function setNextStage(state: PipelineState): void {
  switch (state.currentStage) {
    case Stage.Preflight:
      state.currentStage = Stage.Intake;
      return;
    case Stage.Intake:
      state.currentStage = Stage.TaskSelection;
      return;
    case Stage.TaskSelection:
      state.currentStage = Stage.BranchSetup;
      return;
    case Stage.BranchSetup:
      state.currentStage = Stage.PlanningGate;
      return;
    case Stage.PlanningGate:
      state.currentStage = state.mode === 'plan-only' ? Stage.Complete : Stage.Implementation;
      return;
    case Stage.Implementation:
      state.currentStage = Stage.Verification;
      return;
    case Stage.Verification:
      state.currentStage = Stage.JudgeReview;
      return;
    case Stage.JudgeReview:
      state.currentStage = Stage.HumanApproval;
      return;
    case Stage.HumanApproval:
      state.currentStage = Stage.PrPrep;
      return;
    case Stage.PrPrep:
      state.currentStage = Stage.Complete;
      return;
    default:
      return;
  }
}

function progress(stream: vscode.ChatResponseStream, text: string): void {
  const maybe = stream as unknown as { progress?: (value: string) => void };
  if (typeof maybe.progress === 'function') {
    maybe.progress(text);
  } else {
    stream.markdown(`\n${text}\n`);
  }
}

function makeAuditEntry(
  state: PipelineState,
  stage: Stage,
  result: StageResult,
  durationMs: number,
  config: AltaConfig
): StageAuditEntry {
  const retryAttempt = stage === Stage.PlanningGate
    ? state.planningRetries
    : stage === Stage.Implementation
      ? state.implementationRetries
      : 0;

  return {
    stage,
    model: modelForStage(stage, config),
    inputTokens: result.tokenUsage.input,
    outputTokens: result.tokenUsage.output,
    mcpToolCalls: result.mcpCalls,
    retryAttempt,
    judgeVerdict: result.judgeVerdict ?? null,
    outcome: result.success ? 'passed' : 'failed',
    haltReason: state.haltReason,
    durationMs,
    timestamp: new Date().toISOString(),
    verificationChecks: result.verificationChecks,
    selfFixes: result.selfFixes,
    decision: result.decision,
    prNumber: result.prNumber
  };
}

function halt(state: PipelineState, reason: string): void {
  state.halted = true;
  state.haltReason = reason;
  state.currentStage = Stage.Halted;
}

async function executeStage(
  state: PipelineState,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler,
  auditLogger: AuditLogger
): Promise<StageResult> {
  const stage = state.currentStage;
  progress(stream, `Running stage: ${stage}`);

  const started = Date.now();
  const runner = getRunner(stage);
  const result = await runner(state, stream, token, context, config, assembler);
  const duration = Date.now() - started;

  const audit = makeAuditEntry(state, stage, result, duration, config);
  state.stageHistory.push(audit);
  await auditLogger.logStage(state.storyId, state.taskId || 'unassigned', audit);

  stream.markdown(`\n### ${stage}\n${result.output}\n`);
  return result;
}

function applyStageResult(state: PipelineState, stage: Stage, result: StageResult): void {
  switch (stage) {
    case Stage.Intake:
      state.intakeOutput = result.output;
      break;
    case Stage.TaskSelection:
      state.taskId = result.taskId ?? state.taskId;
      state.selectedTaskTitle = result.taskTitle ?? state.selectedTaskTitle;
      state.selectedTaskSlug = result.taskSlug ?? state.selectedTaskSlug;
      break;
    case Stage.BranchSetup:
      state.branchName = result.branchName ?? state.branchName;
      break;
    case Stage.PlanningGate:
      if (result.success) {
        state.approvedPlan = result.output;
      }
      state.lastJudgeVerdict = result.judgeVerdict ?? null;
      break;
    case Stage.Implementation:
      state.implementationOutput = result.output;
      if (result.files) {
        state.changedFiles = result.files;
      }
      break;
    case Stage.Verification:
      state.verificationOutput = result.output;
      break;
    case Stage.JudgeReview:
      state.lastJudgeVerdict = result.judgeVerdict ?? null;
      break;
    case Stage.HumanApproval:
      if (result.decision === 'APPROVED' || result.decision === 'REJECTED') {
        state.humanDecision = result.decision;
      }
      break;
    default:
      break;
  }
}

function applyFailureRouting(state: PipelineState, stage: Stage, result: StageResult, config: AltaConfig): void {
  if (stage === Stage.PlanningGate) {
    state.planningRetries += 1;
    if (state.planningRetries > config.stages.planningGate.maxRetries) {
      halt(state, `Planning retries exceeded max (${config.stages.planningGate.maxRetries}).`);
      return;
    }
    state.currentStage = Stage.PlanningGate;
    return;
  }

  if (stage === Stage.Implementation) {
    state.implementationRetries += 1;
    if (state.implementationRetries > config.stages.implementation.maxRetries) {
      halt(state, `Implementation retries exceeded max (${config.stages.implementation.maxRetries}).`);
      return;
    }
    state.currentStage = Stage.Implementation;
    return;
  }

  if (stage === Stage.Verification) {
    const maxSelfFix = config.stages.implementation.selfFixAttempts ?? 0;
    state.selfFixAttempts += 1;
    if (state.selfFixAttempts > maxSelfFix) {
      halt(state, `Verification failed and self-fix attempts exceeded limit (${maxSelfFix}).`);
      return;
    }

    state.implementationRetries += 1;
    if (state.implementationRetries > config.stages.implementation.maxRetries) {
      halt(state, `Verification failed and implementation retries exceeded max (${config.stages.implementation.maxRetries}).`);
      return;
    }

    state.currentStage = Stage.Implementation;
    return;
  }

  if (stage === Stage.JudgeReview) {
    state.implementationRetries += 1;
    if (state.implementationRetries > config.stages.implementation.maxRetries) {
      halt(state, `Judge failed and implementation retries exceeded max (${config.stages.implementation.maxRetries}).`);
      return;
    }
    state.currentStage = Stage.Implementation;
    return;
  }

  if (stage === Stage.HumanApproval && result.decision === 'REJECTED') {
    state.currentStage = state.changedFiles && state.changedFiles.length > 0 ? Stage.Implementation : Stage.PlanningGate;
    return;
  }

  halt(state, `Stage ${stage} failed: ${result.output}`);
}

async function runLoop(
  state: PipelineState,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler,
  auditLogger: AuditLogger
): Promise<void> {
  while (state.currentStage !== Stage.Complete && state.currentStage !== Stage.Halted) {
    const stage = state.currentStage;

    try {
      const result = await executeStage(state, stream, token, context, config, assembler, auditLogger);
      applyStageResult(state, stage, result);

      if (!result.success) {
        applyFailureRouting(state, stage, result, config);
      } else {
        if (state.mode === 'plan-only' && stage === Stage.PlanningGate) {
          state.currentStage = Stage.Complete;
        } else if (stage === Stage.Verification && config.verification.mustPassBeforeJudge && !result.success) {
          applyFailureRouting(state, stage, result, config);
        } else {
          setNextStage(state);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (stage === Stage.JudgeReview) {
        halt(state, `Judge call failed and cannot be bypassed: ${message}`);
      } else {
        halt(state, `Unhandled exception in ${stage}: ${message}`);
      }
    }

    await persistState(context, state);
  }

  if (state.currentStage === Stage.Complete) {
    stream.markdown('Pipeline complete.');
  } else {
    stream.markdown(`Pipeline halted: ${state.haltReason ?? 'Unknown reason'}`);
  }

  await persistState(context, state);
}

export async function runPipeline(
  storyId: string,
  mode: string,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler,
  auditLogger: AuditLogger
): Promise<void> {
  const state = makeInitialState(storyId, mode);
  await persistState(context, state);
  await runLoop(state, stream, token, context, config, assembler, auditLogger);
}

export async function resumePipeline(
  storyId: string,
  taskId: string,
  stream: vscode.ChatResponseStream,
  token: vscode.CancellationToken,
  context: vscode.ExtensionContext,
  config: AltaConfig,
  assembler: ContextAssembler,
  auditLogger: AuditLogger
): Promise<void> {
  let state: PipelineState;
  try {
    state = await readState(context, storyId);
  } catch {
    stream.markdown(`No persisted state found for story ${storyId}.`);
    return;
  }

  if (taskId && state.taskId && taskId !== state.taskId) {
    stream.markdown(`Requested task ${taskId}, but persisted state is for task ${state.taskId}. Resuming persisted task.`);
  }

  if (state.halted) {
    stream.markdown(`Pipeline is halted. Reason: ${state.haltReason ?? 'Unknown reason'}`);
    state.halted = false;
    state.haltReason = null;
    if (state.currentStage === Stage.Halted) {
      state.currentStage = Stage.PlanningGate;
    }
  }

  await runLoop(state, stream, token, context, config, assembler, auditLogger);
}
