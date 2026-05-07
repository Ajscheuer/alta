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
const judge_1 = require("../judge");
const output_1 = require("../output");
async function run(state, _stream, token, _context, config, assembler) {
    const stageConfig = config.stages.planningGate;
    const model = await (0, config_1.resolveModelByFamily)(stageConfig.model, stageConfig.fallbackModel, (0, output_1.getOutputChannel)());
    const combinedContext = await assembler.buildStageContext('planningGate', state.storyId, []);
    const priorSummaries = await assembler.getPriorTaskSummaries(state.storyId);
    const lessons = await assembler.getLessonsLearned();
    const prompt = [
        combinedContext,
        '# Story and Task',
        `Story ID: ${state.storyId}`,
        `Task ID: ${state.taskId}`,
        `Task Title: ${state.selectedTaskTitle ?? '(unknown)'}`,
        '# Prior Task Summaries',
        JSON.stringify(priorSummaries, null, 2),
        '# Lessons Learned',
        lessons || '(none)',
        'Produce an implementation plan including:',
        '- files to create',
        '- files to modify',
        '- algorithm approach',
        '- verification strategy'
    ].join('\n\n');
    const response = await (0, sendAndCount_1.sendAndCount)(model, [vscode.LanguageModelChatMessage.User(prompt)], {}, null, token);
    const judgeInput = [
        'Evaluate this proposed implementation plan.',
        response.responseText
    ].join('\n\n');
    const judge = await (0, judge_1.runJudge)(judgeInput, config, assembler, token);
    const passed = judge.verdict.verdict === 'PASS' && judge.verdict.confidence >= stageConfig.judgeThreshold;
    return {
        success: passed,
        output: response.responseText,
        tokenUsage: {
            input: response.inputTokens + judge.tokenUsage.input,
            output: response.outputTokens + judge.tokenUsage.output
        },
        mcpCalls: [],
        judgeVerdict: judge.verdict
    };
}
