import { PT, dateForDisplay } from "@/lib/pacific";
import { T } from "./adminTheme";
import type { ClientResources } from "@/lib/clientResources";
import type { AdminInquiry } from "@/lib/adminInquiries";
import { formatSessionTime12h, normalizeClientSessionDate, type ClientSessionDTO } from "@/lib/clientSessions";
import { portalScheduleInput } from "@/lib/portalSchedule";

type Props = {
  inquiry: Pick<AdminInquiry, "session_type" | "session_date" | "preferred_time" | "location">;
  portal: Pick<ClientSessionDTO, "sessionType" | "sessionDate" | "location" | "meetingPoint"> | null;
  repeatClient: boolean;
  signed?: ClientResources["signedSession"];
};

const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: PT,
});

function matchingPortal({ inquiry, portal, repeatClient }: Props) {
  // The portal matcher can return a single email match even for a different shoot.
  if (!portal) return null;
  const day = normalizeClientSessionDate(portal.sessionDate);
  const type = inquiry.session_type?.trim().toLowerCase();
  const portalType = portal.sessionType?.trim().toLowerCase();
  if (type && portalType && type !== portalType) return null;
  if (day && inquiry.session_date && day !== inquiry.session_date) return null;
  if (repeatClient && (!day || day !== inquiry.session_date || !type || type !== portalType)) return null;
  return portal;
}

export default function ClientSessionDetails(props: Props) {
  const { inquiry } = props;
  const portal = matchingPortal(props);
  const [portalDay, clock] = portalScheduleInput(portal?.sessionDate ?? null).split("T");
  const savedDay = inquiry.session_date || portalDay;
  const conflict = savedDay && props.signed?.date && savedDay !== props.signed.date;
  const signed = conflict ? undefined : props.signed;
  const day = signed?.date || savedDay;
  const time = inquiry.preferred_time?.trim();
  const range = time && /\d.*(?:–|—|-| to ).*\d/.test(time) ? time : null;
  const sessionTime = signed?.time?.trim() || range || formatSessionTime12h(clock || time) || time;
  const timeLabel = signed?.time || clock || (day && time?.match(/\d/)) || !time
    ? "Session time (PT)" : "Preferred time";
  const venue = signed?.location?.trim() || portal?.location?.trim() || inquiry.location?.trim();
  const meeting = signed?.location?.trim() ? null : portal?.meetingPoint?.trim();
  const fields = [
    ["Session date", day ? dayFormat.format(dateForDisplay(day)) : signed?.dateLabel],
    [timeLabel, sessionTime],
    ["Location", [venue, meeting !== venue && meeting].filter(Boolean).join(" · ")],
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 py-3 text-sm" style={{ color: T.ink }}>
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium" style={{ color: T.inkSoft }}>{label}</dt>
          <dd className="font-bold [overflow-wrap:anywhere]" style={{ color: value ? T.ink : T.amber }}>
            {value || "To confirm"}
          </dd>
        </div>
      ))}
      {conflict && <div className="text-xs font-semibold" style={{ color: T.amber }}>
        <dt>Signed contract date differs</dt>
        <dd>{props.signed?.date} · Review contract</dd>
      </div>}
    </dl>
  );
}
