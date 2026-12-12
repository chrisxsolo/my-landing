import type { EmailContext } from "./buildEmailContext";
import type { ValidationIssue } from "./validateEmailDraft";

// Common answers that share few literal words with the request.
function answersTopic(question: string, draft: string) {
  if (/\b(?:weather|rain|storms?)\b/i.test(question) && /\b(?:rain|storm|weather)/i.test(draft)) {
    return /\b(?:reschedul\w*|(?:another|new|different) date|move (?:it|the session))\b/i.test(draft);
  }
  if (/\b(?:turnaround|photos|gallery|pictures|pics)\b/i.test(question) && /\b(?:ready|turnaround|weeks?|days?)\b/i.test(question)) {
    return /\b(?:gallery|delivery|photos|turnaround)\b/i.test(draft) && /\b(?:days?|weeks?)\b/i.test(draft);
  }
  if (/\bcontract\b/i.test(question) && /\b(?:correct|update|fix)\b/i.test(question)) {
    return /\bcontract\b/i.test(draft) && /\b(?:correct|update|fix|revise)\w*/i.test(draft);
  }
  if (/\b(?:deposit|retainer)\b/i.test(question) && /\bhow\b/i.test(question)) {
    return /\b(?:deposit|retainer)\b/i.test(draft) && /\b(?:Venmo|Zelle)\b/i.test(draft);
  }
  return /\bwhat time\b/i.test(question) && /\b\d{1,2}(?::\d\d)?\s*[ap]m\b/i.test(draft);
}

/** Flags a client question the draft never addresses. */
export function checkQuestionsAnswered(draft: string, context: EmailContext): ValidationIssue[] {
  const draftWords = new Set(draft.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/));
  const stopWords = new Set([
    "the","a","an","is","are","do","does","can","could","would","will","you",
    "your","i","we","my","me","and","or","to","for","of","in","on","at","it",
    "that","this","have","has","be","any","if","so","what","when","where","how",
  ]);

  const issues: ValidationIssue[] = [];
  for (const question of context.thread.digest.openQuestions) {
    if (answersTopic(question, draft)) continue;
    if (context.constraints.paymentReview && /\b(?:deposit|payment|retainer)\b/i.test(question)
      && /\b(?:check|confirm|follow up|get back to you)\b/i.test(draft)) continue;
    const keywords = question
      .toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)
      .filter((word) => word.length > 3 && !stopWords.has(word));
    if (!keywords.length) continue;

    // Prefix-matched, so an answer worded differently still counts: a draft
    // that says "for prep, I'd go with soft colors" does answer "any tips for
    // preparing?", and exact matching called it unanswered.
    const draftList = [...draftWords];
    const covered = keywords.filter((word) => {
      if (draftWords.has(word)) return true;
      const stem = word.slice(0, 4);
      return draftList.some((candidate) => candidate.length > 3 && candidate.startsWith(stem));
    }).length / keywords.length;
    if (covered < 0.34) {
      issues.push({
        type: "unanswered_question", category: "style", severity: "medium",
        description: "A question in this conversation looks unanswered.",
        excerpt: question,
      });
    }
  }
  return issues;
}
