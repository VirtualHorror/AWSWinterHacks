@id("forbid-cross-mode-sandbox-to-team")
forbid (
  principal is KohraGuard::VisitorSession,
  action == KohraGuard::Action::"IssueHold",
  resource is KohraGuard::TrialSnapshot
) when {
  resource.mode == "TEAM_PHONE" || context.requestedMode == "TEAM_PHONE"
};

@id("forbid-issue-stale-preview")
forbid (
  principal,
  action == KohraGuard::Action::"IssueHold",
  resource is KohraGuard::TrialSnapshot
) when {
  resource.isStale == true
};

@id("forbid-phone-send-in-sandbox")
forbid (
  principal,
  action == KohraGuard::Action::"SendPhone",
  resource is KohraGuard::Incident
) when {
  resource.mode != "TEAM_PHONE"
};

@id("forbid-phone-send-unarmed-or-unapproved")
forbid (
  principal,
  action == KohraGuard::Action::"SendPhone",
  resource is KohraGuard::Incident
) when {
  resource.armed == false || resource.approvedRecipient == false
};

@id("forbid-phone-send-expired-or-attempted")
forbid (
  principal,
  action == KohraGuard::Action::"SendPhone",
  resource is KohraGuard::Incident
) when {
  context.isExpired == true || context.alreadyAttempted == true || resource.noticeState != "ACTIVE"
};

@id("forbid-cross-mode-visitor-on-team-incident")
forbid (
  principal is KohraGuard::VisitorSession,
  action in [
    KohraGuard::Action::"Acknowledge",
    KohraGuard::Action::"TakeReview",
    KohraGuard::Action::"ResolveDrill"
  ],
  resource is KohraGuard::Incident
) when {
  resource.mode == "TEAM_PHONE"
};

@id("forbid-ack-after-deadline")
forbid (
  principal,
  action == KohraGuard::Action::"Acknowledge",
  resource is KohraGuard::Incident
) when {
  context.deadlineReached == true
};

@id("forbid-ack-when-escalated-or-inactive")
forbid (
  principal,
  action == KohraGuard::Action::"Acknowledge",
  resource is KohraGuard::Incident
) when {
  resource.ownerState != "AWAITING_DRIVER" || resource.noticeState != "ACTIVE"
};

@id("forbid-ack-wrong-edition")
forbid (
  principal,
  action == KohraGuard::Action::"Acknowledge",
  resource is KohraGuard::Incident
) when {
  context.edition != resource.boundEdition
};

@id("forbid-escalate-already-owned-or-resolved")
forbid (
  principal,
  action == KohraGuard::Action::"Escalate",
  resource is KohraGuard::Incident
) when {
  resource.ownerState != "AWAITING_DRIVER" || resource.caseState == "DRILL_RESOLVED"
};

@id("forbid-resolve-without-owner")
forbid (
  principal,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  resource.ownerState != "DRIVER_ACKNOWLEDGED" && resource.ownerState != "SUPERVISOR_CLAIMED"
};

@id("forbid-resolve-missing-or-stale-recheck")
forbid (
  principal,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  context.hasRecheckEvidence == false || context.recheckIsFresh == false
};

@id("forbid-resolve-unknown-coverage")
forbid (
  principal,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  context.coverageComplete == false
};

@id("forbid-resolve-hold-still-present")
forbid (
  principal,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  context.holdStillPresent == true
};

@id("forbid-resolve-missing-local-confirmation")
forbid (
  principal,
  action == KohraGuard::Action::"ResolveDrill",
  resource is KohraGuard::Incident
) when {
  context.localConfirmationChecked == false
};
