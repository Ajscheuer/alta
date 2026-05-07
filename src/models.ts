export enum Stage {
  Preflight = 'preflight',
  Intake = 'intake',
  TaskSelection = 'taskSelection',
  BranchSetup = 'branchSetup',
  PlanningGate = 'planningGate',
  Implementation = 'implementation',
  Verification = 'verification',
  JudgeReview = 'judgeReview',
  HumanApproval = 'humanApproval',
  PrPrep = 'prPrep',
  Complete = 'complete',
  Halted = 'halted'
}

export interface PipelineState {
  storyId: string;
  taskId: string;
  currentStage: Stage;
  mode: 'full-pipeline' | 'plan-only';
  planningRetries: number;
  implementationRetries: number;
  selfFixAttempts: number;
  lastJudgeVerdict: JudgeVerdict | null;
  approvedPlan: string | null;
  halted: boolean;
  haltReason: string | null;
  stageHistory: StageAuditEntry[];
  startedAt: string;
  intakeOutput?: string;
  selectedTaskTitle?: string;
  selectedTaskSlug?: string;
  branchName?: string;
  implementationOutput?: string;
  verificationOutput?: string;
  changedFiles?: Array<{ path: string; lineCount: number }>;
  humanDecision?: 'APPROVED' | 'REJECTED';
}

export interface JudgeVerdict {
  verdict: 'PASS' | 'FAIL';
  confidence: number;
  notes: string;
}

export interface McpCallLog {
  server: string;
  tool: string;
  args: Record<string, unknown>;
  durationMs: number;
}

export interface StageAuditEntry {
  stage: Stage;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  mcpToolCalls: McpCallLog[];
  retryAttempt: number;
  judgeVerdict: JudgeVerdict | null;
  outcome: 'approved' | 'halted' | 'retrying' | 'awaiting-human' | 'passed' | 'failed';
  haltReason: string | null;
  durationMs: number;
  timestamp: string;
  verificationChecks?: Record<string, boolean>;
  selfFixes?: number;
  decision?: string;
  prNumber?: number;
}

export interface StageResult {
  success: boolean;
  output: string;
  tokenUsage: { input: number; output: number };
  mcpCalls: McpCallLog[];
  judgeVerdict?: JudgeVerdict;
  verificationChecks?: Record<string, boolean>;
  selfFixes?: number;
  decision?: string;
  prNumber?: number;
  files?: Array<{ path: string; lineCount: number }>;
  taskId?: string;
  taskTitle?: string;
  taskSlug?: string;
  branchName?: string;
}

export interface AltaConfig {
  projectName: string;
  stages: Record<string, StageConfig>;
  agents: AgentConfig[];
  branchPattern: string;
  verification: VerificationConfig;
}

export interface StageConfig {
  model: string;
  fallbackModel?: string;
  maxRetries: number;
  judgeThreshold: number;
  promptFile: string;
  selfFixAttempts?: number;
}

export interface AgentConfig {
  id: string;
  instructionsFile: string;
  filePatterns: string[];
}

export interface VerificationConfig {
  commands: string[];
  mustPassBeforeJudge: boolean;
}

export interface TaskSummary {
  taskId: string;
  title: string;
  filesCreated: string[];
  filesModified: string[];
  planSummary: string;
  decisions: string[];
  completedAt: string;
}
