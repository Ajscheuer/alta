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
exports.runCommand = runCommand;
const child_process_1 = require("child_process");
const vscode = __importStar(require("vscode"));
async function runCommand(command, cwd) {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const effectiveCwd = cwd ?? workspaceRoot;
    return await new Promise(resolve => {
        (0, child_process_1.exec)(command, {
            cwd: effectiveCwd,
            timeout: 120_000,
            maxBuffer: 10 * 1024 * 1024
        }, (error, stdout, stderr) => {
            if (!error) {
                resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '' });
                return;
            }
            // For process exit errors, the exit code is on error.code as a number.
            // For Node-level errors (ENOENT, timeout, etc.), error.code is a string.
            // Fall back to error.status (used by some Node versions) or default to 1.
            let exitCode = 1;
            if (typeof error.code === 'number') {
                exitCode = error.code;
            }
            else if (typeof error.status === 'number') {
                exitCode = error.status;
            }
            resolve({ exitCode, stdout: stdout ?? '', stderr: stderr ?? '' });
        });
    });
}
