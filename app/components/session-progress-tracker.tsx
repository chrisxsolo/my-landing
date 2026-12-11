import { getClientSessionProgress, type ClientSessionStatus } from "@/lib/clientSessions";
import styles from "./session-workspace.module.css";

export default function SessionProgressTracker({ status }: { status: ClientSessionStatus }) {
  const steps = getClientSessionProgress(status);
  const currentIndex = Math.max(0, steps.findIndex(step => step.state === "current"));
  const current = steps[currentIndex];
  const next = steps[currentIndex + 1];

  return (
    <details className={styles.progress}>
      <summary>
        Session progress · {current.label}
        <small>Step {currentIndex + 1} of {steps.length}{next && ` · Next: ${next.label}`}</small>
      </summary>
      <ol className={styles.timeline} aria-label="Inquiry to delivery">
        {steps.map((step, index) => (
          <li key={step.value} aria-current={step.state === "current" ? "step" : undefined}>
            <span aria-hidden="true">{index + 1}.</span>
            <div>{step.label}{step.state !== "upcoming" && <strong> · {step.state === "current" ? "Now" : "Done"}</strong>}</div>
          </li>
        ))}
      </ol>
    </details>
  );
}
