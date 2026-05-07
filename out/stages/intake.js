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
const mcp_1 = require("../utils/mcp");
const output_1 = require("../output");
function stringifyToolResult(result) {
    if (typeof result === 'string') {
        return result;
    }
    try {
        return JSON.stringify(result, null, 2);
    }
    catch {
        return String(result);
    }
}
async function run(state, _stream, token, _context, config, assembler) {
    const mcpCalls = [];
    const ado = await (0, mcp_1.invokeMcpTool)('ado-remote-mcp.get_work_item', { id: state.storyId }, token);
    mcpCalls.push(ado.mcpLog);
    const storyText = stringifyToolResult(ado.result);
    const titleMatch = storyText.match(/"title"\s*:\s*"([^"]+)"|title\s*[:=]\s*(.+)/i);
    const storyTitle = (titleMatch?.[1] ?? titleMatch?.[2] ?? `Story ${state.storyId}`).trim();
    const architecture = await (0, mcp_1.invokeMcpTool)('allata-dataproduct-mcp.search', { query: storyTitle }, token);
    mcpCalls.push(architecture.mcpLog);
    const stagePrompt = await assembler.getStagePrompt('intake');
    const baseline = await assembler.getBaselineContext();
    const modelConfig = config.stages.intake;
    const model = await (0, config_1.resolveModelByFamily)(modelConfig.model, modelConfig.fallbackModel, (0, output_1.getOutputChannel)());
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
    const response = await (0, sendAndCount_1.sendAndCount)(model, messages, {}, null, token);
    return {
        success: true,
        output: response.responseText,
        tokenUsage: { input: response.inputTokens, output: response.outputTokens },
        mcpCalls
    };
}
