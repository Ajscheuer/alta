"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.runPipeline = runPipeline;
exports.resumePipeline = resumePipeline;
const vscode = __importStar(require("vscode"));
const models_1 = require("./models");
const preflight = __importStar(require("./stages/preflight"));
const intake = __importStar(require("./stages/intake"));
const taskSelection = __importStar(require("./stages/taskSelection"));
const branchSetup = __importStar(require("./stages/branchSetup"));
const planningGate = __importStar(require("./stages/planningGate"));
const implementation = __importStar(require("./stages/implementation"));
const verification = __importStar(require("./stages/verification"));
const judgeReview = __importStar(require("./stages/judgeReview"));
const humanApproval = __importStar(require("./stages/humanApproval"));
const prPrep = __importStar(require("./stages/prPrep"));
function getStateUri(context, storyId) {
    return vscode.Uri.joinPath(context.globalStorageUri, storyId, 'state.json');
}
async function persistState(context, state) {
    const dir = vscode.Uri.joinPath(context.globalStorageUri, state.storyId);
    await vscode.workspace.fs.createDirectory(dir);
    const file = getStateUri(context, state.storyId);
    await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(state, null, 2), 'utf8'));
}
async function readState(context, storyId) {
    const file = getStateUri(context, storyId);
    const bytes = await vscode.workspace.fs.readFile(file);
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
}
function modelForStage(stage, config) {
    switch (stage) {
        case models_1.Stage.Intake:
            return config.stages.intake.model;
        case models_1.Stage.TaskSelection:
            return config.stages.taskSelection.model;
        case models_1.Stage.BranchSetup:
            return config.stages.branchSetup.model;
        case models_1.Stage.PlanningGate:
            return config.stages.planningGate.model;
        case models_1.Stage.Implementation:
            return config.stages.implementation.model;
        case models_1.Stage.JudgeReview:
            return config.stages.judgeReview.model;
        case models_1.Stage.PrPrep:
            return config.stages.prPrep.model;
        default:
            return null;
    }
}
function getRunner(stage) {
    switch (stage) {
        case models_1.Stage.Preflight:
            return preflight.run;
        case models_1.Stage.Intake:
            return intake.run;
        case models_1.Stage.TaskSelection:
            return taskSelection.run;
        case models_1.Stage.BranchSetup:
            return branchSetup.run;
        case models_1.Stage.PlanningGate:
            return planningGate.run;
        case models_1.Stage.Implementation:
            return implementation.run;
        case models_1.Stage.Verification:
            return verification.run;
        case models_1.Stage.JudgeReview:
            return judgeReview.run;
        case models_1.Stage.HumanApproval:
            return humanApproval.run;
        case models_1.Stage.PrPrep:
            return prPrep.run;
        default:
            throw new Error(`No runner for stage ${stage}`);
    }
}
function makeInitialState(storyId, mode) {
    return {
        storyId,
        taskId: '',
        currentStage: models_1.Stage.Preflight,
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
function setNextStage(state) {
    switch (state.currentStage) {
        case models_1.Stage.Preflight:
            state.currentStage = models_1.Stage.Intake;
            return;
        case models_1.Stage.Intake:
            state.currentStage = models_1.Stage.TaskSelection;
            return;
        case models_1.Stage.TaskSelection:
            state.currentStage = models_1.Stage.BranchSetup;
            return;
        case models_1.Stage.BranchSetup:
            state.currentStage = models_1.Stage.PlanningGate;
            return;
        case models_1.Stage.PlanningGate:
            state.currentStage = state.mode === 'plan-only' ? models_1.Stage.Complete : models_1.Stage.Implementation;
            return;
        case models_1.Stage.Implementation:
            state.currentStage = models_1.Stage.Verification;
            return;
        case models_1.Stage.Verification:
            state.currentStage = models_1.Stage.JudgeReview;
            return;
        case models_1.Stage.JudgeReview:
            state.currentStage = models_1.Stage.HumanApproval;
            return;
        case models_1.Stage.HumanApproval:
            state.currentStage = models_1.Stage.PrPrep;
            return;
        case models_1.Stage.PrPrep:
            state.currentStage = models_1.Stage.Complete;
            return;
        default:
            return;
    }
}
function progress(stream, text) {
    const maybe = stream;
    if (typeof maybe.progress === 'function') {
        maybe.progress(text);
    }
    else {
        stream.markdown(`\n${text}\n`);
    }
}
function makeAuditEntry(state, stage, result, durationMs, config) {
    const retryAttempt = stage === models_1.Stage.PlanningGate
        ? state.planningRetries
        : stage === models_1.Stage.Implementation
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
function halt(state, reason) {
    state.halted = true;
    state.haltReason = reason;
    state.currentStage = models_1.Stage.Halted;
}
async function executeStage(state, stream, token, context, config, assembler, auditLogger) {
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
function applyStageResult(state, stage, result) {
    switch (stage) {
        case models_1.Stage.Intake:
            state.intakeOutput = result.output;
            break;
        case models_1.Stage.TaskSelection:
            state.taskId = result.taskId ?? state.taskId;
            state.selectedTaskTitle = result.taskTitle ?? state.selectedTaskTitle;
            state.selectedTaskSlug = result.taskSlug ?? state.selectedTaskSlug;
            break;
        case models_1.Stage.BranchSetup:
            state.branchName = result.branchName ?? state.branchName;
            break;
        case models_1.Stage.PlanningGate:
            if (result.success) {
                state.approvedPlan = result.output;
            }
            state.lastJudgeVerdict = result.judgeVerdict ?? null;
            break;
        case models_1.Stage.Implementation:
            state.implementationOutput = result.output;
            if (result.files) {
                state.changedFiles = result.files;
            }
            break;
        case models_1.Stage.Verification:
            state.verificationOutput = result.output;
            break;
        case models_1.Stage.JudgeReview:
            state.lastJudgeVerdict = result.judgeVerdict ?? null;
            break;
        case models_1.Stage.HumanApproval:
            if (result.decision === 'APPROVED' || result.decision === 'REJECTED') {
                state.humanDecision = result.decision;
            }
            break;
        default:
            break;
    }
}
function applyFailureRouting(state, stage, result, config) {
    if (stage === models_1.Stage.PlanningGate) {
        state.planningRetries += 1;
        if (state.planningRetries > config.stages.planningGate.maxRetries) {
            halt(state, `Planning retries exceeded max (${config.stages.planningGate.maxRetries}).`);
            return;
        }
        state.currentStage = models_1.Stage.PlanningGate;
        return;
    }
    if (stage === models_1.Stage.Implementation) {
        state.implementationRetries += 1;
        if (state.implementationRetries > config.stages.implementation.maxRetries) {
            halt(state, `Implementation retries exceeded max (${config.stages.implementation.maxRetries}).`);
            return;
        }
        state.currentStage = models_1.Stage.Implementation;
        return;
    }
    if (stage === models_1.Stage.Verification) {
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
        state.currentStage = models_1.Stage.Implementation;
        return;
    }
    if (stage === models_1.Stage.JudgeReview) {
        state.implementationRetries += 1;
        if (state.implementationRetries > config.stages.implementation.maxRetries) {
            halt(state, `Judge failed and implementation retries exceeded max (${config.stages.implementation.maxRetries}).`);
            return;
        }
        state.currentStage = models_1.Stage.Implementation;
        return;
    }
    if (stage === models_1.Stage.HumanApproval && result.decision === 'REJECTED') {
        state.currentStage = state.changedFiles && state.changedFiles.length > 0 ? models_1.Stage.Implementation : models_1.Stage.PlanningGate;
        return;
    }
    halt(state, `Stage ${stage} failed: ${result.output}`);
}
async function runLoop(state, stream, token, context, config, assembler, auditLogger) {
    while (state.currentStage !== models_1.Stage.Complete && state.currentStage !== models_1.Stage.Halted) {
        const stage = state.currentStage;
        try {
            const result = await executeStage(state, stream, token, context, config, assembler, auditLogger);
            applyStageResult(state, stage, result);
            if (!result.success) {
                applyFailureRouting(state, stage, result, config);
            }
            else {
                if (state.mode === 'plan-only' && stage === models_1.Stage.PlanningGate) {
                    state.currentStage = models_1.Stage.Complete;
                }
                else if (stage === models_1.Stage.Verification && config.verification.mustPassBeforeJudge && !result.success) {
                    applyFailureRouting(state, stage, result, config);
                }
                else {
                    setNextStage(state);
                }
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (stage === models_1.Stage.JudgeReview) {
                halt(state, `Judge call failed and cannot be bypassed: ${message}`);
            }
            else {
                halt(state, `Unhandled exception in ${stage}: ${message}`);
            }
        }
        await persistState(context, state);
    }
    if (state.currentStage === models_1.Stage.Complete) {
        stream.markdown('Pipeline complete.');
    }
    else {
        stream.markdown(`Pipeline halted: ${state.haltReason ?? 'Unknown reason'}`);
    }
    await persistState(context, state);
}
async function runPipeline(storyId, mode, stream, token, context, config, assembler, auditLogger) {
    const state = makeInitialState(storyId, mode);
    await persistState(context, state);
    await runLoop(state, stream, token, context, config, assembler, auditLogger);
}
async function resumePipeline(storyId, taskId, stream, token, context, config, assembler, auditLogger) {
    let state;
    try {
        state = await readState(context, storyId);
    }
    catch {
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
        if (state.currentStage === models_1.Stage.Halted) {
            state.currentStage = models_1.Stage.PlanningGate;
        }
    }
    await runLoop(state, stream, token, context, config, assembler, auditLogger);
}
