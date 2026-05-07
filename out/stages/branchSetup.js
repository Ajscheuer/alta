"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildBranchName = buildBranchName;
exports.run = run;
const mcp_1 = require("../utils/mcp");
function buildBranchName(pattern, workItemId, slug) {
    return pattern
        .replace('{workItemId}', workItemId)
        .replace('{slug}', slug || `task-${workItemId}`);
}
async function run(state, _stream, token, _context, config, _assembler) {
    const branchName = buildBranchName(config.branchPattern, state.taskId, state.selectedTaskSlug ?? `task-${state.taskId}`);
    const mcpCalls = [];
    const update = await (0, mcp_1.invokeMcpTool)('ado-remote-mcp.update_work_item', {
        id: state.taskId,
        state: 'In Progress',
        assignToCurrentUser: true
    }, token);
    mcpCalls.push(update.mcpLog);
    return {
        success: true,
        output: [
            `Branch to create: ${branchName}`,
            `Run: git checkout -b ${branchName}`,
            'Updated ADO task state to In Progress and assigned to current user.'
        ].join('\n'),
        tokenUsage: { input: 0, output: 0 },
        mcpCalls,
        branchName
    };
}
