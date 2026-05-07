"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.run = run;
const judge_1 = require("../judge");
const files_1 = require("../utils/files");
async function run(state, _stream, token, _context, config, assembler) {
    const diff = await (0, files_1.getGitDiff)();
    const input = [
        '# Approved Plan',
        state.approvedPlan ?? '(none)',
        '# Verification Output',
        state.verificationOutput ?? '(none)',
        '# Git Diff',
        diff || '(no diff)'
    ].join('\n\n');
    const judged = await (0, judge_1.runJudge)(input, config, assembler, token);
    const success = judged.verdict.verdict === 'PASS' && judged.verdict.confidence >= config.stages.judgeReview.judgeThreshold;
    return {
        success,
        output: `Judge verdict: ${judged.verdict.verdict} (${judged.verdict.confidence})\n${judged.verdict.notes}`,
        tokenUsage: judged.tokenUsage,
        mcpCalls: [],
        judgeVerdict: judged.verdict
    };
}
