"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.run = run;
const terminal_1 = require("../utils/terminal");
function mapCheckName(command) {
    const normalized = command.toLowerCase();
    if (normalized.includes('build')) {
        return 'build';
    }
    if (normalized.includes('test')) {
        return 'test';
    }
    if (normalized.includes('lint') || normalized.includes('format')) {
        return 'lint';
    }
    if (normalized.includes('typecheck') || normalized.includes('tsc')) {
        return 'typecheck';
    }
    return command;
}
async function run(_state, _stream, _token, _context, config, _assembler) {
    const checks = {};
    const logs = [];
    for (const command of config.verification.commands) {
        const result = await (0, terminal_1.runCommand)(command);
        const checkName = mapCheckName(command);
        checks[checkName] = result.exitCode === 0;
        logs.push([
            `Command: ${command}`,
            `Exit: ${result.exitCode}`,
            'STDOUT:',
            result.stdout.trim() || '(empty)',
            'STDERR:',
            result.stderr.trim() || '(empty)'
        ].join('\n'));
        if (result.exitCode !== 0) {
            return {
                success: false,
                output: logs.join('\n\n---\n\n'),
                tokenUsage: { input: 0, output: 0 },
                mcpCalls: [],
                verificationChecks: checks
            };
        }
    }
    return {
        success: true,
        output: logs.join('\n\n---\n\n'),
        tokenUsage: { input: 0, output: 0 },
        mcpCalls: [],
        verificationChecks: checks
    };
}
