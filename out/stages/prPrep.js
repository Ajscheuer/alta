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
exports.registerPrCommands = registerPrCommands;
exports.run = run;
const vscode = __importStar(require("vscode"));
const mcp_1 = require("../utils/mcp");
const pendingPrActions = new Map();
function registerPrCommands(context) {
    context.subscriptions.push(vscode.commands.registerCommand('alta.createPr', async (id) => {
        const resolve = pendingPrActions.get(id);
        if (resolve) {
            resolve('CREATE');
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand('alta.editPr', async (id) => {
        const resolve = pendingPrActions.get(id);
        if (resolve) {
            resolve('EDIT');
        }
    }));
}
function extractModuleFromBranch(branchName) {
    if (!branchName) {
        return 'story';
    }
    const parts = branchName.split('/');
    return parts[0] || 'story';
}
async function run(state, stream, token, _context, _config, assembler) {
    const moduleName = extractModuleFromBranch(state.branchName);
    const title = `feat(${moduleName}): ${state.selectedTaskTitle ?? `Task ${state.taskId}`}`;
    const files = state.changedFiles ?? [];
    const tokenTotal = state.stageHistory.reduce((sum, item) => sum + item.inputTokens + item.outputTokens, 0);
    const judge = state.lastJudgeVerdict;
    const body = [
        `## Story\n${state.storyId}`,
        `## Task\n${state.taskId} - ${state.selectedTaskTitle ?? '(unknown)'}`,
        `## Plan Summary\n${state.approvedPlan ?? '(none)'}`,
        `## Files Changed\n${files.length ? files.map(f => `- ${f.path} (${f.lineCount} lines)`).join('\n') : '- (none)'}`,
        `## Verification Evidence\n${state.verificationOutput ?? '(none)'}`,
        `## Judge Verdict\n${judge ? `${judge.verdict} (${judge.confidence}) - ${judge.notes}` : '(none)'}`,
        `## Token Total\n${tokenTotal}`
    ].join('\n\n');
    stream.markdown(`## PR Draft\n\n### Title\n${title}\n\n### Body\n${body}`);
    const actionId = `${state.storyId}-${state.taskId}-${Date.now()}`;
    stream.button(new vscode.ChatResponseCommandButtonPart({ command: 'alta.createPr', title: 'Create PR', arguments: [actionId] }));
    stream.button(new vscode.ChatResponseCommandButtonPart({ command: 'alta.editPr', title: 'Edit First', arguments: [actionId] }));
    const choice = await new Promise(resolve => {
        pendingPrActions.set(actionId, resolve);
        token.onCancellationRequested(() => resolve('EDIT'));
    });
    pendingPrActions.delete(actionId);
    if (choice === 'EDIT') {
        return {
            success: false,
            output: 'User chose to edit before creating PR.',
            tokenUsage: { input: 0, output: 0 },
            mcpCalls: []
        };
    }
    const pr = await (0, mcp_1.invokeMcpTool)('ado-remote-mcp.create_pull_request', {
        title,
        description: body,
        sourceBranch: state.branchName,
        targetBranch: 'develop',
        workItemId: state.taskId
    }, token);
    const summary = {
        taskId: state.taskId,
        title: state.selectedTaskTitle ?? `Task ${state.taskId}`,
        filesCreated: files.map(f => f.path),
        filesModified: files.map(f => f.path),
        planSummary: state.approvedPlan ?? '',
        decisions: [`PR created from ${state.branchName ?? '(unknown branch)'}`],
        completedAt: new Date().toISOString()
    };
    await assembler.writeTaskSummary(state.storyId, summary);
    let prNumber = 0;
    const resultText = (() => {
        if (typeof pr.result === 'string') {
            return pr.result;
        }
        try {
            return JSON.stringify(pr.result, null, 2);
        }
        catch {
            return String(pr.result);
        }
    })();
    const match = resultText.match(/"?(prNumber|pullRequestId|id)"?\s*[:=]\s*"?(\d+)"?/i);
    if (match?.[2]) {
        prNumber = Number(match[2]);
    }
    return {
        success: true,
        output: `PR creation requested.\n${resultText}`,
        tokenUsage: { input: 0, output: 0 },
        mcpCalls: [pr.mcpLog],
        prNumber
    };
}
