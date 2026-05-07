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
exports.registerApprovalCommands = registerApprovalCommands;
exports.run = run;
const vscode = __importStar(require("vscode"));
const files_1 = require("../utils/files");
const pendingApprovals = new Map();
function registerApprovalCommands(context) {
    context.subscriptions.push(vscode.commands.registerCommand('alta.approve', async (approvalId) => {
        const resolve = pendingApprovals.get(approvalId);
        if (resolve) {
            resolve('APPROVED');
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand('alta.reject', async (approvalId) => {
        const resolve = pendingApprovals.get(approvalId);
        if (resolve) {
            resolve('REJECTED');
        }
    }));
}
function totalTokens(state) {
    return state.stageHistory.reduce((sum, stage) => sum + stage.inputTokens + stage.outputTokens, 0);
}
async function appendLesson(storyId, taskId, critique) {
    const line = `- ${new Date().toISOString()} | story=${storyId} task=${taskId} | ${critique}`;
    if (!(await (0, files_1.workspaceFileExists)('.alta/lessons.md'))) {
        await (0, files_1.writeWorkspaceFile)('.alta/lessons.md', `${line}\n`);
        return;
    }
    const existing = await (0, files_1.readWorkspaceFile)('.alta/lessons.md');
    const next = `${existing.trimEnd()}\n${line}\n`;
    await (0, files_1.writeWorkspaceFile)('.alta/lessons.md', next);
}
async function run(state, stream, token, _context, _config, _assembler) {
    const changedFiles = state.changedFiles ?? [];
    const verificationSummary = state.stageHistory.find(s => s.stage === 'verification')?.verificationChecks ?? {};
    const verdict = state.lastJudgeVerdict;
    stream.markdown([
        '## Human Approval',
        '',
        '### Plan Summary',
        state.approvedPlan ?? '(none)',
        '',
        '### Files Changed',
        changedFiles.length ? changedFiles.map(f => `- ${f.path} (${f.lineCount} lines)`).join('\n') : '- (none)',
        '',
        '### Verification Results',
        Object.keys(verificationSummary).length
            ? Object.entries(verificationSummary).map(([k, v]) => `- ${k}: ${v ? 'PASS' : 'FAIL'}`).join('\n')
            : '- (none)',
        '',
        '### Judge Verdict',
        verdict ? `- ${verdict.verdict} (${verdict.confidence})\n- ${verdict.notes}` : '- (none)',
        '',
        `### Total Tokens\n${totalTokens(state)}`
    ].join('\n'));
    const approvalId = `${state.storyId}-${state.taskId}-${Date.now()}`;
    stream.button(new vscode.ChatResponseCommandButtonPart({ command: 'alta.approve', title: 'Approve', arguments: [approvalId] }));
    stream.button(new vscode.ChatResponseCommandButtonPart({ command: 'alta.reject', title: 'Reject', arguments: [approvalId] }));
    const decision = await new Promise(resolve => {
        pendingApprovals.set(approvalId, resolve);
        token.onCancellationRequested(() => resolve('REJECTED'));
    });
    pendingApprovals.delete(approvalId);
    if (decision === 'APPROVED') {
        return {
            success: true,
            output: 'Human approval received.',
            tokenUsage: { input: 0, output: 0 },
            mcpCalls: [],
            decision
        };
    }
    const critique = await vscode.window.showInputBox({
        prompt: 'Alta rejection critique',
        placeHolder: 'Describe what should change before approval.'
    });
    await appendLesson(state.storyId, state.taskId, critique?.trim() || 'No critique provided.');
    return {
        success: false,
        output: 'Human rejected the output and critique was appended to .alta/lessons.md.',
        tokenUsage: { input: 0, output: 0 },
        mcpCalls: [],
        decision
    };
}
