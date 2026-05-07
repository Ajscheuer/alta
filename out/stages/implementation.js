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
function parseFileBlocks(response) {
    const blocks = [];
    const regex = /### FILE:\s*(.+)\n```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g;
    let match = null;
    while ((match = regex.exec(response)) !== null) {
        blocks.push({ path: match[1].trim(), content: match[2] });
    }
    return blocks;
}
function countLines(content) {
    return content.split('\n').length;
}
async function run(state, _stream, token, _context, config, assembler) {
    const stageConfig = config.stages.implementation;
    const model = await (0, config_1.resolveModelByFamily)(stageConfig.model, stageConfig.fallbackModel, (0, output_1.getOutputChannel)());
    const plannedFiles = (state.approvedPlan ?? '')
        .split('\n')
        .filter(line => line.toLowerCase().includes('file'))
        .map(line => line.replace(/^[-*\s]+/, '').trim());
    const contextText = await assembler.buildStageContext('implementation', state.storyId, plannedFiles);
    const matchedInstructions = await assembler.getInstructionsForFiles(plannedFiles);
    const prompt = [
        contextText,
        '# Approved Plan',
        state.approvedPlan ?? '(none)',
        '# Additional Domain Instructions',
        matchedInstructions || '(none)',
        '# Previous Verification Failures',
        state.verificationOutput ?? '(none)',
        'Generate implementation output with one or more blocks using this exact format:',
        '### FILE: relative/path.ext',
        '```language',
        '<full file content>',
        '```'
    ].join('\n\n');
    const response = await (0, sendAndCount_1.sendAndCount)(model, [vscode.LanguageModelChatMessage.User(prompt)], {}, null, token);
    const files = parseFileBlocks(response.responseText);
    if (files.length === 0) {
        return {
            success: false,
            output: 'Implementation response did not contain any parseable file blocks.',
            tokenUsage: { input: response.inputTokens, output: response.outputTokens },
            mcpCalls: []
        };
    }
    const root = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!root) {
        return {
            success: false,
            output: 'No workspace folder is open.',
            tokenUsage: { input: response.inputTokens, output: response.outputTokens },
            mcpCalls: []
        };
    }
    const changedFiles = [];
    for (const file of files) {
        const pathParts = file.path.split('/').filter(Boolean);
        const fileUri = vscode.Uri.joinPath(root, ...pathParts);
        const parentPath = pathParts.slice(0, -1);
        if (parentPath.length > 0) {
            await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, ...parentPath));
        }
        await vscode.workspace.fs.writeFile(fileUri, Buffer.from(file.content, 'utf8'));
        changedFiles.push({ path: file.path, lineCount: countLines(file.content) });
    }
    const output = [
        'Wrote implementation files:',
        ...changedFiles.map(f => `- ${f.path} (${f.lineCount} lines)`)
    ].join('\n');
    return {
        success: true,
        output,
        tokenUsage: { input: response.inputTokens, output: response.outputTokens },
        mcpCalls: [],
        files: changedFiles
    };
}
