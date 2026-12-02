import { useState } from "react";
import { ClockCounterClockwise, DownloadSimple } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { Avatar, PageHead, Empty, download } from "../components/kit";
import { toCsv } from "../engine/csv";

export default function ActivityPage() {
  const { business, users } = useStore();
  const [who, setWho] = useState("all");
  const list = (business?.activity ?? []).filter((a) => who === "all" || a.userId === who);
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "Someone";
  const when = (iso: string) => new Date(iso).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <PageHead title="Activity" sub="Who did what, and when. Kept for the last 500 actions.">
        <select className="input" style={{ width: "auto" }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter by person">
          <option value="all">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <button className="btn" onClick={() => download("activity.csv", toCsv([["When", "Who", "Action", "Detail"], ...list.map((a) => [a.at, name(a.userId), a.action, a.detail])]))}><DownloadSimple size={16} />Export</button>
      </PageHead>
      <section className="card pad-0">
        {list.length === 0 ? <Empty icon={<ClockCounterClockwise size={22} />} title="Nothing yet" /> : (
          <div className="divide">
            {list.map((a) => (
              <div key={a.id} className="row" style={{ padding: "12px 18px", gap: 12 }}>
                <Avatar name={name(a.userId)} gray />
                <div style={{ flex: 1, minWidth: 0 }}><span className="strong small">{name(a.userId)}</span> <span className="small">{a.action.toLowerCase()}</span><div className="tiny muted">{a.detail}</div></div>
                <span className="tiny muted" style={{ whiteSpace: "nowrap" }}>{when(a.at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
