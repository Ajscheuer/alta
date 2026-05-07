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
exports.run = run;
const vscode = __importStar(require("vscode"));
const config_1 = require("../config");
const sendAndCount_1 = require("../sendAndCount");
const output_1 = require("../output");
function slugify(input) {
    return input
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}
function parseTaskSelection(text) {
    const taskIdMatch = text.match(/task\s*id\s*[:=]\s*(\d+)/i) ?? text.match(/\b(\d{3,})\b/);
    const titleMatch = text.match(/task\s*title\s*[:=]\s*(.+)/i);
    const rationaleMatch = text.match(/rationale\s*[:=]\s*([\s\S]+)/i);
    return {
        taskId: taskIdMatch?.[1] ?? '',
        taskTitle: titleMatch?.[1]?.trim() ?? `Task ${taskIdMatch?.[1] ?? 'unknown'}`,
        rationale: rationaleMatch?.[1]?.trim() ?? text
    };
}
async function run(state, _stream, token, _context, config, assembler) {
    const baseline = await assembler.getBaselineContext();
    const stagePrompt = await assembler.getStagePrompt('taskSelection');
    const modelConfig = config.stages.taskSelection;
    const model = await (0, config_1.resolveModelByFamily)(modelConfig.model, modelConfig.fallbackModel, (0, output_1.getOutputChannel)());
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
    const response = await (0, sendAndCount_1.sendAndCount)(model, messages, {}, null, token);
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
