import { T, Icon } from "../ui";
import type { ConversationBrief } from "./replyContext";

const descriptions = {
  reply: "The client wrote last. Check their latest request.",
  waiting: "The next step appears to be with the client.",
  follow_up: "You offered to follow up. Check what’s still outstanding.",
  acknowledged: "The client acknowledged or resolved the request.",
  sent: "You sent the last email. No new request found.",
  review: "Check the latest email before drafting.",
};

export default function ReplySummary({ brief }: { brief: ConversationBrief }) {
  const { count, complete, questions, status } = brief;
  if (!count && complete) return null;
  return (
    <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl text-xs leading-relaxed"
      style={{ background: T.inset, color: T.inkSoft }}>
      <Icon name="chat" size={14} className="shrink-0 mt-0.5" style={{ color: T.action }} />
      <div className="min-w-0">
        {questions.length > 0 ? (
          <>
            <p className="font-bold" style={{ color: T.ink }}>Questions since your last reply</p>
            <ul className="list-disc pl-4 mt-0.5 space-y-0.5 [overflow-wrap:anywhere]">
              {questions.map(q => <li key={q}>{q}</li>)}
            </ul>
          </>
        ) : complete && <p>{descriptions[status]}</p>}
        {!complete && <p className="font-semibold" style={{ color: T.ink }}>
          Gmail history is incomplete. Check the conversation before sending.
        </p>}
      </div>
    </div>
  );
}
