"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Stage = void 0;
var Stage;
(function (Stage) {
    Stage["Preflight"] = "preflight";
    Stage["Intake"] = "intake";
    Stage["TaskSelection"] = "taskSelection";
    Stage["BranchSetup"] = "branchSetup";
    Stage["PlanningGate"] = "planningGate";
    Stage["Implementation"] = "implementation";
    Stage["Verification"] = "verification";
    Stage["JudgeReview"] = "judgeReview";
    Stage["HumanApproval"] = "humanApproval";
    Stage["PrPrep"] = "prPrep";
    Stage["Complete"] = "complete";
    Stage["Halted"] = "halted";
})(Stage || (exports.Stage = Stage = {}));
