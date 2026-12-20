@id("permit-visitor-issue-sandbox-hold")
permit (
  principal is KohraGuard::VisitorSession,
  action == KohraGuard::Action::"IssueHold",
  resource is KohraGuard::TrialSnapshot
) when {
  resource.mode == "BROWSER_SANDBOX" &&
  context.requestedMode == "BROWSER_SANDBOX" &&
  resource.ownerSessionId == principal.sessionId &&
  resource.previewDecision == "HOLD" &&
  resource.isStale == false
};

@id("permit-operator-issue-team-hold")
permit (
  principal is KohraGuard::TeamOperator,
  action == KohraGuard::Action::"IssueHold",
  resource is KohraGuard::TrialSnapshot
) when {
  resource.mode == "TEAM_PHONE" &&
  context.requestedMode == "TEAM_PHONE" &&
  resource.previewDecision == "HOLD" &&
  resource.isStale == false &&
  principal.consentActive == true &&
  context.consentActive == true &&
  resource.approvedRecipient == true
};

@id("permit-workflow-send-phone")
permit (
  principal is KohraGuard::Workflow,
  action == KohraGuard::Action::"SendPhone",
  resource is KohraGuard::Incident
) when {
  resource.mode == "TEAM_PHONE" &&
  resource.armed == true &&
  resource.approvedRecipient == true &&
  resource.noticeState == "ACTIVE" &&
  context.isExpired == false &&
  context.alreadyAttempted == false
};

@id("permit-driver-ack-team-incident")
permit (
  principal is KohraGuard::BoundDriver,
  action == KohraGuard::Action::"Acknowledge",
  resource is KohraGuard::Incident
) when {
  resource.mode == "TEAM_PHONE" &&
  principal.boundRunId == resource.runId &&
  principal.boundEdition == resource.boundEdition &&
  principal.boundMessageId == resource.boundMessageId &&
  context.edition == resource.boundEdition &&
  context.messageId == resource.boundMessageId &&
  resource.noticeState == "ACTIVE" &&
  resource.ownerState == "AWAITING_DRIVER" &&
  context.deadlineReached == false
};

@id("permit-visitor-ack-sandbox-incident")
permit (
  principal is KohraGuard::VisitorSession,
  action == KohraGuard::Action::"Acknowledge",
  resource is KohraGuard::Incident
) when {
  resource.mode == "BROWSER_SANDBOX" &&
  principal.sessionId == resource.ownerSessionId &&
  context.edition == resource.boundEdition &&
  resource.noticeState == "ACTIVE" &&
  resource.ownerState == "AWAITING_DRIVER" &&
  context.deadlineReached == false
};

@id("permit-workflow-escalate")
permit (
  principal is KohraGuard::Workflow,
  action == KohraGuard::Action::"Escalate",
  resource is KohraGuard::Incident
) when {
  (context.overdueUnanswered == true || context.deliveryFailed == true) &&
  resource.ownerState == "AWAITING_DRIVER" &&
  resource.caseState != "DRILL_RESOLVED"
};

@id("permit-operator-take-review")
permit (
  principal is KohraGuard::TeamOperator,
  action == KohraGuard::Action::"TakeReview",
  resource is KohraGuard::Incident
) when {
  principal.dutyRole == "Supervisor" &&
  resource.mode == "TEAM_PHONE" &&
  context.requestedMode == "TEAM_PHONE" &&
  resource.caseState != "DRILL_RESOLVED" &&
  (resource.ownerState == "SUPERVISOR_DUE" || resource.caseState == "NEEDS_REVIEW")
};

@id("permit-visitor-take-sandbox-review")
permit (
  principal is KohraGuard::VisitorSession,
  action == KohraGuard::Action::"TakeReview",
  resource is KohraGuard::Incident
) when {
  principal.sessionId == resource.ownerSessionId &&
  resource.mode == "BROWSER_SANDBOX" &&
  context.requestedMode == "BROWSER_SANDBOX" &&
  resource.caseState != "DRILL_RESOLVED" &&
  (resource.ownerState == "SUPERVISOR_DUE" || resource.caseState == "NEEDS_REVIEW")
};

@id("permit-operator-resolve-drill")
permit (
  principal is KohraGuard::TeamOperator,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  principal.dutyRole == "Supervisor" &&
  resource.mode == "TEAM_PHONE" &&
  context.requestedMode == "TEAM_PHONE" &&
  resource.caseState != "DRILL_RESOLVED"
};

@id("permit-visitor-resolve-sandbox-drill")
permit (
  principal is KohraGuard::VisitorSession,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  principal.sessionId == resource.ownerSessionId &&
  principal.simulatedRole == "Supervisor" &&
  resource.mode == "BROWSER_SANDBOX" &&
  context.requestedMode == "BROWSER_SANDBOX" &&
  resource.caseState != "DRILL_RESOLVED"
};
