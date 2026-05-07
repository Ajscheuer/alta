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
exports.invokeMcpTool = invokeMcpTool;
const vscode = __importStar(require("vscode"));
function splitToolName(toolName) {
    const parts = toolName.split('.');
    if (parts.length >= 2) {
        return { server: parts[0], tool: parts.slice(1).join('.') };
    }
    return { server: 'unknown', tool: toolName };
}
async function invokeMcpTool(toolName, input, token, toolInvocationToken) {
    const call = async () => {
        if (typeof vscode.lm.invokeTool !== 'function') {
            throw new Error('vscode.lm.invokeTool is not available in this VS Code version. Requires >= 1.95.');
        }
        const started = Date.now();
        const result = await vscode.lm.invokeTool(toolName, { input, toolInvocationToken }, token);
        const durationMs = Date.now() - started;
        const parsed = splitToolName(toolName);
        const mcpLog = {
            server: parsed.server,
            tool: parsed.tool,
            args: input,
            durationMs
        };
        return { result, mcpLog };
    };
    try {
        return await call();
    }
    catch (firstError) {
        try {
            return await call();
        }
        catch (secondError) {
            const firstMessage = firstError instanceof Error ? firstError.message : String(firstError);
            const secondMessage = secondError instanceof Error ? secondError.message : String(secondError);
            throw new Error(`MCP tool invocation failed for ${toolName} after retry. First error: ${firstMessage}. Second error: ${secondMessage}`);
        }
    }
}
