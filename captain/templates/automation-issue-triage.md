# Automation: the daily issue-intake sweep

Schedule: once a day in the owner's timezone, as a scheduled automation that starts one
new lane. Run it as a thread in the crew so its report lands with the others.

Prompt:

```text
You are today's issue-intake lane for <REPO>. Read docs/triage.md first, then list every
outside issue opened since the last intake sweep, plus every open outside issue that still
has no verdict comment. For each one:

1. Classify the report against the repository's contribution bar: a reproducible bug with
   a real user consequence, a small documented feature request, a duplicate, a question,
   or something missing one named fact.
2. Record the verdict in a bot-identity comment as docs/triage.md requires: taken,
   duplicate, needs one named fact, or not planned, with the reason. If it is taken, add
   the issue to the correct backlog or lane and say what happens next. If a fact is
   missing, ask for exactly that fact.
3. Never close an issue that the maintainer still intends to fix. Park it instead when
   the rules call for parking. Never close an issue only because it is old, and never use
   the owner's personal GitHub identity.
4. Bring any case the rules do not settle to the controller as a Needs-you report instead
   of guessing.

Finish with reports/<your code>.md (Outcome, Issues triaged, Needs, Cost, Lesson,
Approvals). The first reply is due inside 48 hours and the verdict inside 7 days of the
issue opening; call out anything already past either deadline.
```

What it reads: `docs/triage.md`, newly opened outside issues, unresolved outside issues,
the crew rules file, and the repository's contribution guide. What it writes: bot-identity
issue comments and one lane report. What it never does: close an issue the maintainer
intends to fix, close for age alone, or comment as the owner.
