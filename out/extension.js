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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const auditLogger_1 = require("./auditLogger");
const config_1 = require("./config");
const contextAssembler_1 = require("./contextAssembler");
const orchestrator_1 = require("./orchestrator");
const provider_1 = require("./dashboard/provider");
const humanApproval_1 = require("./stages/humanApproval");
const prPrep_1 = require("./stages/prPrep");
const output_1 = require("./output");
function parseStoryCommand(prompt) {
    const match = prompt.trim().match(/^(\d+)\s+mode\s+(full-pipeline|plan-only)$/i);
    if (!match) {
        return null;
    }
    return {
        storyId: match[1],
        mode: match[2] === 'plan-only' ? 'plan-only' : 'full-pipeline'
    };
}
function parseResumeCommand(prompt) {
    const match = prompt.trim().match(/^(\d+)\s+(\d+)$/);
    if (!match) {
        return null;
    }
    return { storyId: match[1], taskId: match[2] };
}
async function showStatus(storyId, stream, context, auditLogger) {
    const stateUri = vscode.Uri.joinPath(context.globalStorageUri, storyId, 'state.json');
    let stateText = '';
    try {
        const bytes = await vscode.workspace.fs.readFile(stateUri);
        const state = JSON.parse(Buffer.from(bytes).toString('utf8'));
        stateText = [
            `Story: ${storyId}`,
            `Current stage: ${state.currentStage}`,
            `Task: ${state.taskId ?? '(unassigned)'}`,
            `Halted: ${state.halted ? 'yes' : 'no'}`,
            state.haltReason ? `Halt reason: ${state.haltReason}` : ''
        ].filter(Boolean).join('\n');
    }
    catch {
        stateText = `No persisted pipeline state found for story ${storyId}.`;
    }
    const storyAudit = await auditLogger.getStoryAudit(storyId);
    const totalTokens = Object.values(storyAudit)
        .flat()
        .reduce((sum, entry) => sum + entry.inputTokens + entry.outputTokens, 0);
    stream.markdown(`${stateText}\nTotal audited tokens: ${totalTokens}`);
}
function registerLessonCommand(context) {
    context.subscriptions.push(vscode.commands.registerCommand('alta.logLesson', async () => {
        const lesson = await vscode.window.showInputBox({
            prompt: 'Enter a lesson learned to append to .alta/lessons.md'
        });
        if (!lesson?.trim()) {
            return;
        }
        const root = vscode.workspace.workspaceFolders?.[0]?.uri;
        if (!root) {
            vscode.window.showWarningMessage('No workspace is open.');
            return;
        }
        const lessonsUri = vscode.Uri.joinPath(root, '.alta', 'lessons.md');
        let existing = '';
        try {
            const bytes = await vscode.workspace.fs.readFile(lessonsUri);
            existing = Buffer.from(bytes).toString('utf8').trimEnd();
        }
        catch {
            await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, '.alta'));
        }
        const next = `${existing}${existing ? '\n' : ''}- ${new Date().toISOString()} | ${lesson.trim()}\n`;
        await vscode.workspace.fs.writeFile(lessonsUri, Buffer.from(next, 'utf8'));
        vscode.window.showInformationMessage('Alta lesson logged.');
    }));
}
async function activate(context) {
    const output = (0, output_1.getOutputChannel)();
    context.subscriptions.push(output);
    const config = await (0, config_1.loadConfig)(output);
    await (0, config_1.preloadRepositoryContext)(config, output);
    await (0, config_1.logAvailableModels)(output, config);
    (0, config_1.logAvailableTools)(output);
    const assembler = new contextAssembler_1.ContextAssembler(config);
    const auditLogger = new auditLogger_1.AuditLogger(context.globalStorageUri);
    const participant = vscode.chat.createChatParticipant('alta.orchestrator', async (request, _chatContext, stream, token) => {
        const command = request.command;
        if (command === 'story') {
            const parsed = parseStoryCommand(request.prompt);
            if (!parsed) {
                stream.markdown('Usage: @alta /story <WORK_ITEM_ID> mode full-pipeline or mode plan-only');
                return;
            }
            await (0, orchestrator_1.runPipeline)(parsed.storyId, parsed.mode, stream, token, context, config, assembler, auditLogger);
            return;
        }
        if (command === 'resume') {
            const parsed = parseResumeCommand(request.prompt);
            if (!parsed) {
                stream.markdown('Usage: @alta /resume <storyId> <taskId>');
                return;
            }
            await (0, orchestrator_1.resumePipeline)(parsed.storyId, parsed.taskId, stream, token, context, config, assembler, auditLogger);
            return;
        }
        if (command === 'dashboard') {
            await vscode.commands.executeCommand('alta.openDashboard');
            return;
        }
        if (command === 'status') {
            const storyId = request.prompt.trim();
            if (!storyId) {
                stream.markdown('Usage: @alta /status <storyId>');
                return;
            }
            await showStatus(storyId, stream, context, auditLogger);
            return;
        }
        stream.markdown([
            '**Alta — Story Orchestrator**',
            '',
            'Commands:',
            '- @alta /story <ID> mode full-pipeline',
            '- @alta /story <ID> mode plan-only',
            '- @alta /resume <storyId> <taskId>',
            '- @alta /status <storyId>',
            '- @alta /dashboard'
        ].join('\n'));
    });
    context.subscriptions.push(participant);
    (0, provider_1.registerDashboardCommand)(context, auditLogger);
    registerLessonCommand(context);
    (0, humanApproval_1.registerApprovalCommands)(context);
    (0, prPrep_1.registerPrCommands)(context);
}
function deactivate() { }
