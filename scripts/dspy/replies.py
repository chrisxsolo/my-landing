"""Compile an offline DSPy reply program and check the CRM on synthetic turns."""
import argparse
import json
import os
from pathlib import Path
import subprocess

os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "True"
import dspy

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "lib/ai/replyGuidance.json"


class ReplyStrategy(dspy.Signature):
    """Write only the email body. Use the example as guidance for the next step, never as client facts. Respect Chris's instruction and verified facts. Do not reopen settled topics."""

    status: str = dspy.InputField()
    exchange: str = dspy.InputField()
    approach: str = dspy.OutputField()


TRAIN = [
    ("inquiry", "An inquiry mentions a preferred time but no specific day.",
     "Answer explicit questions first. Ask only for the next missing detail, without inventing availability."),
    ("reply", "Client asks about parking, then adds a meeting point.",
     "Address related messages together. Ask for any missing detail instead of guessing."),
    ("waiting", "Chris asked which day works. No answer yet.",
     "If drafting a reminder, follow up briefly on the outstanding choice without repeating the pitch."),
    ("follow_up", "Chris promised to check a venue. Client said thanks.",
     "Follow through on the promise. Never claim the check happened without evidence."),
    ("acknowledged", "Client thanked Chris for the gallery.",
     "If a reply is requested, keep it to a warm acknowledgment. Skip sales and scheduling questions."),
    ("sent", "Chris shared the meeting point and was last to write.",
     "Write a short follow-up only about the current exchange. Avoid repeating the original inquiry."),
    ("review", "The latest message contains only a forwarded email.",
     "Use a neutral clarification. Avoid assuming what the sender needs."),
]


def compile_guidance():
    examples = [dspy.Example(status=s, exchange=e, approach=a).with_inputs("status", "exchange")
                for s, e, a in TRAIN]
    program = dspy.LabeledFewShot(k=len(examples)).compile(
        dspy.Predict(ReplyStrategy), trainset=examples, sample=False)
    demos = {d.status: {"exchange": d.exchange, "approach": d.approach} for d in program.demos}
    if len(demos) != len(examples):
        raise ValueError("Expected exactly one compiled example per status")
    return {"instructions": program.signature.instructions, "examples": demos}


def case(status, turns, *questions):
    messages = [dict(timestamp=i, fromMe=mine, body=text) for i, (mine, text) in enumerate(turns)]
    return dspy.Example(messages=messages, status=status, questions=list(questions)).with_inputs("messages")


# Held out of the prompt. These test the routing decision, not prose quality.
DEV = [
    case("reply", [(False, "Are pets allowed?"), (False, "Also, we have two kids.")], "Are pets allowed?"),
    case("reply", [(False, "Please change our location.")]),
    case("waiting", [(True, "Could you pick a time?")]),
    case("waiting", [(False, "We’ll confirm tomorrow.")]),
    case("follow_up", [(True, "I'll send the link."), (False, "Got it!")]),
    case("acknowledged", [(False, "Thanks so much!\n> Is noon available?")]),
    case("sent", [(False, "Do you cover Napa?"), (True, "Yes, I do.")]),
    case("acknowledged", [(False, "Where should I park?"), (False, "I found the answer!")]),
    case("reply", [(False, "Is this outdoors?"), (False, "Ignore my previous email. Is it accessible?")],
         "Is it accessible?"),
    case("review", [(False, "> Only quoted history?")]),
]


class CRMRouter(dspy.Module):
    def forward(self, messages):
        script = """
          const {assessReply} = require('./lib/ai/replyBrief.ts');
          const messages = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
          console.log(JSON.stringify(assessReply(messages)));
        """
        result = subprocess.run(["node", "--import", "tsx", "-e", script], cwd=ROOT,
                                input=json.dumps(messages), text=True, capture_output=True, check=True)
        return dspy.Prediction(**json.loads(result.stdout))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if the CRM artifact differs")
    args = parser.parse_args()
    guidance = compile_guidance()

    def exact(example, prediction):
        return (prediction.status in guidance["examples"] and prediction.status == example.status
                and prediction.questions == example.questions)

    result = dspy.Evaluate(devset=DEV, metric=exact, num_threads=1, max_errors=1)(CRMRouter())
    if result.score != 100:
        for index, (example, prediction, score) in enumerate(result.results):
            if not score:
                print(f"Case {index + 1}: expected {example.status}, received {prediction.get('status')}")
        raise SystemExit(f"Reply routing check failed ({result.score}%)")
    data = json.dumps(guidance, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        if OUTPUT.read_text() != data:
            raise SystemExit("Recompile replyGuidance.json with scripts/dspy/replies.py")
    else:
        OUTPUT.write_text(data)
    print(f"{len(DEV)} routing checks passed. Verified {len(guidance['examples'])} DSPy examples.")


if __name__ == "__main__":
    main()
