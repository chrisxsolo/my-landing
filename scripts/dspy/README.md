# CRM reply guidance

The dashboard reads one selected Gmail conversation on demand. The conversation
workspace uses its loaded messages. Both use the same TypeScript reply rules.
A fresh draft includes one matching example from the compiled DSPy program.
No Python process, external training job, or second model call runs in production.

## Reproduce the artifact

Run from the repository root with the Node dependencies installed and Python 3.12.

    python3.12 -m venv /tmp/solo-dspy
    /tmp/solo-dspy/bin/python -m pip install -r scripts/dspy/requirements.txt
    /tmp/solo-dspy/bin/python scripts/dspy/replies.py --check
    npm test -- tests/unit/ai

Use synthetic examples only. Change TRAIN or the signature in replies.py and run
without --check to rebuild lib/ai/replyGuidance.json. Review the diff before release.
DSPy LabeledFewShot attaches the hand-written examples. The CRM selects by status
to keep token use bounded. The compiler has no access to an inbox or CRM database.

DSPy Evaluate runs the TypeScript router on held-out conversations. It requires an
exact status and question list for each. It does not score email writing quality.
The rules use English phrasing, keep up to five questions, and treat a sent reply
as closing the prior turn. Check partial answers and complex reschedules manually.
Dashboard quick drafts use up to 12 recent two-party messages. The dashboard
rejects a stale selection when the latest message ID or sender changes.

Design references include [Inbox Zero](https://github.com/elie222/inbox-zero)
and [DSPy](https://github.com/stanfordnlp/dspy).
