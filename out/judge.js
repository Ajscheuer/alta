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
exports.runJudge = runJudge;
const vscode = __importStar(require("vscode"));
const config_1 = require("./config");
const sendAndCount_1 = require("./sendAndCount");
const output_1 = require("./output");
function parseJudgeResponse(text) {
    let verdict = 'FAIL';
    let confidence = 0;
    let notes = 'Judge response unparseable';
    try {
        const maybeJson = JSON.parse(text);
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
    }
    catch {
        const verdictMatch = text.match(/verdict\s*[:=]\s*(PASS|FAIL)/i);
        const confidenceMatch = text.match(/confidence\s*[:=]\s*(\d{1,3})/i);
        const notesMatch = text.match(/notes\s*[:=]\s*([\s\S]+)/i);
        if (verdictMatch?.[1]) {
            verdict = verdictMatch[1].toUpperCase();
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
async function runJudge(input, config, assembler, token) {
    const judgeConfig = config.stages.judgeReview;
    const model = await (0, config_1.resolveModelByFamily)(judgeConfig.model, judgeConfig.fallbackModel, (0, output_1.getOutputChannel)());
    const judgePrompt = await assembler.getStagePrompt('judgeReview');
    const systemContext = [
        '# Judge Prompt',
        judgePrompt,
        '# Evaluation Input',
        input,
        'Return JSON: {"verdict":"PASS|FAIL","confidence":0-100,"notes":"..."}'
    ].join('\n\n');
    const messages = [
        vscode.LanguageModelChatMessage.User(systemContext)
    ];
    const response = await (0, sendAndCount_1.sendAndCount)(model, messages, {}, null, token);
    const parsed = parseJudgeResponse(response.responseText);
    return {
        verdict: parsed,
        tokenUsage: { input: response.inputTokens, output: response.outputTokens }
    };
}
