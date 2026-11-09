import { FormEvent, useEffect, useMemo, useState } from "react";

type State = "Needs review" | "Reminders on" | "Ignored";
type Deadline = { id: number | string; title: string; type: string; due: string; countdown: string; source: string; state: State; color: string; origin_ref?: string };
type Channel = { kind: "telegram" | "whatsapp"; address: string; status: string };

const initialDeadlines: Deadline[] = [
  { id: 1, title: "Google Gen AI Exchange", type: "Quiz", due: "Today · 11:59 PM", countdown: "6h 42m", source: "Gmail", state: "Needs review", color: "coral" },
  { id: 2, title: "Flipkart GRiD 7.0", type: "PPT submission", due: "Tomorrow · 11:59 PM", countdown: "1d 6h", source: "Gmail", state: "Reminders on", color: "violet" },
  { id: 3, title: "Tata Imagination Challenge", type: "Registration", due: "20 Nov · 11:59 PM", countdown: "10d 6h", source: "Unstop", state: "Reminders on", color: "blue" },
  { id: 4, title: "Deloitte Campus Hackathon", type: "Round 1", due: "24 Nov · 09:00 PM", countdown: "14d 3h", source: "Gmail", state: "Ignored", color: "green" },
];
const navItems = [{ label: "Deadlines", icon: "▣" }, { label: "Review inbox", icon: "◌" }, { label: "Connections", icon: "↗" }, { label: "Settings", icon: "⚙" }];

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      response.status
        ? `The API returned an unexpected response (${response.status}). Is FastAPI running on port 8000?`
        : "The API could not be reached. Start FastAPI on port 8000.",
    );
  }
  if (!response.ok) {
    const detail = typeof data === "object" && data !== null && "detail" in data
      ? String((data as { detail: unknown }).detail)
      : `Request failed (${response.status}).`;
    throw new Error(detail);
  }
  return data as T;
}

function App() {
  const [activeNav, setActiveNav] = useState("Deadlines");
  const [deadlines, setDeadlines] = useState(initialDeadlines);
  const [filter, setFilter] = useState("All");
  const [modal, setModal] = useState<"add" | "channel" | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    void apiJson<Deadline[]>("/api/deadlines").then((items) => {
      if (items.length) setDeadlines(items);
    }).catch(() => undefined);
  }, []);

  const reviewCount = deadlines.filter((d) => d.state === "Needs review").length;
  const visible = useMemo(() => deadlines.filter((d) => filter === "All" || d.state === filter), [deadlines, filter]);
  function notify(message: string) { setToast(message); window.setTimeout(() => setToast(""), 2600); }
  function approve(id: number | string) { setDeadlines((items) => items.map((item) => item.id === id ? { ...item, state: "Reminders on" } : item)); notify("Reminder enabled."); }
  function ignore(id: number | string) { setDeadlines((items) => items.map((item) => item.id === id ? { ...item, state: "Ignored" } : item)); notify("Deadline ignored."); }
  function openTab(label: string) { setActiveNav(label); setFilter(label === "Review inbox" ? "Needs review" : "All"); }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">u</div><span>unstopify</span></div>
      <div className="sidebar-label">Workspace</div>
      <nav className="nav-list" aria-label="Primary navigation">
        {navItems.map((item) => <button className={`nav-item ${activeNav === item.label ? "active" : ""}`} key={item.label} onClick={() => openTab(item.label)}>
          <span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.label === "Review inbox" && reviewCount > 0 ? <span className="nav-count">{reviewCount}</span> : null}
        </button>)}
      </nav>
      <div className="sidebar-bottom"><div className="free-plan"><div className="plan-row"><span className="status-dot" /><span>Free plan</span><span className="plan-meta">4 / 5</span></div><div className="meter"><span /></div><p>WhatsApp test recipients</p></div><div className="profile"><div className="avatar">R</div><div><strong>Raphel</strong><span>raphel@team.in</span></div></div></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><div><p className="eyebrow">Monday, 9 November 2026</p><h1>{activeNav === "Deadlines" ? "Good morning, Raphel" : activeNav} <span className="wave">✦</span></h1></div><div className="top-actions"><button className="icon-button" onClick={() => notify("No new notifications.")} aria-label="Notifications">♢</button><button className="button button-primary" onClick={() => setModal("add")}>＋ Add deadline</button></div></header>

      {activeNav === "Deadlines" || activeNav === "Review inbox" ? <DeadlineView activeNav={activeNav} reviewCount={reviewCount} visible={visible} filter={filter} setFilter={setFilter} approve={approve} ignore={ignore} onReview={() => openTab("Review inbox")} onExport={() => notify("Export will download your deadlines when storage is connected.")} /> : null}
      {activeNav === "Connections" ? <Connections onAdd={() => setModal("channel")} notify={notify} onDeadlinesUpdated={(items) => setDeadlines(items)} /> : null}
      {activeNav === "Settings" ? <Settings notify={notify} /> : null}
    </main>
    {modal === "add" ? <AddDeadline onClose={() => setModal(null)} onAdded={() => { setModal(null); notify("Deadline added."); }} /> : null}
    {modal === "channel" ? <ChannelModal onClose={() => setModal(null)} onSaved={() => { setModal(null); notify("Channel registered. Send a test to verify it."); }} /> : null}
    {toast ? <div className="toast"><span>✓</span>{toast}</div> : null}
  </div>;
}

function DeadlineView({ activeNav, reviewCount, visible, filter, setFilter, approve, ignore, onReview, onExport }: { activeNav: string; reviewCount: number; visible: Deadline[]; filter: string; setFilter: (value: string) => void; approve: (id: number | string) => void; ignore: (id: number | string) => void; onReview: () => void; onExport: () => void }) {
  return <><section className="attention-banner"><div className="attention-icon">!</div><div><strong>{reviewCount ? `${reviewCount} deadline${reviewCount > 1 ? "s" : ""} need your attention` : "You’re all caught up"}</strong><p>{reviewCount ? "Review them so we know when to remind you." : "New Gmail deadlines will appear here."}</p></div>{reviewCount ? <button onClick={onReview}>Review now <span>→</span></button> : null}</section>
    {activeNav === "Deadlines" ? <section className="stats-grid" aria-label="Deadline summary"><div className="stat-card highlight"><div className="stat-heading"><span className="stat-icon coral-bg">◷</span><span>Next up</span></div><strong>Google Gen AI Exchange</strong><div className="stat-foot"><span>Due today</span><b>6h 42m</b></div></div><div className="stat-card"><div className="stat-heading"><span className="stat-icon blue-bg">✓</span><span>Reminders active</span></div><strong className="big-number">2</strong><div className="stat-foot"><span>Across 2 channels</span></div></div><div className="stat-card"><div className="stat-heading"><span className="stat-icon amber-bg">◌</span><span>Review inbox</span></div><strong className="big-number">{reviewCount}</strong><div className="stat-foot"><span>Found from Gmail</span></div></div></section> : null}
    <section className="deadline-section"><div className="section-heading"><div><h2>{activeNav === "Review inbox" ? "Review inbox" : "Your deadlines"}</h2><p>{activeNav === "Review inbox" ? "Approve only the deadlines you want reminders for." : "Only what matters next. No noise."}</p></div><div className="heading-actions"><button className="button button-quiet" onClick={onExport}>↓ Export</button><div className="filter-tabs" role="tablist">{["All", "Needs review", "Reminders on"].map((item) => <button className={filter === item ? "selected" : ""} key={item} onClick={() => setFilter(item)}>{item}</button>)}</div></div></div>
      <div className="deadline-list">{visible.map((deadline) => <article className={`deadline-row ${deadline.state === "Needs review" ? "needs-review" : ""}`} key={deadline.id}><div className={`deadline-marker ${deadline.color}`}><span /></div><div className="deadline-main"><div className="deadline-title-row"><h3>{deadline.title}</h3><span className={`state-badge ${deadline.state.toLowerCase().replace(/ /g, "-")}`}>{deadline.state}</span></div><p>{deadline.type} <span>·</span> Found via {deadline.source}</p></div><div className="deadline-due"><span>{deadline.due}</span><strong>{deadline.countdown}</strong></div><div className="deadline-actions">{deadline.state === "Needs review" ? <><button className="action-button approve" onClick={() => approve(deadline.id)}>Remind me</button><button className="action-button ignore" onClick={() => ignore(deadline.id)}>Ignore</button></> : <button className="row-menu" onClick={() => setFilter(deadline.state)}>{deadline.state === "Ignored" ? "Restore" : "Filter"} </button>}</div></article>)}{!visible.length ? <div className="empty-state">Nothing here. That’s a good thing.</div> : null}</div></section><div className="hosting-note"><span>●</span> Reminders can arrive up to 10 minutes late on free hosting</div></>;
}

function Connections({ onAdd, notify, onDeadlinesUpdated }: { onAdd: () => void; notify: (message: string) => void; onDeadlinesUpdated: (items: Deadline[]) => void }) {
  const [gmail, setGmail] = useState({ connected: false, configured: false, account_email: "" });
  const [channels, setChannels] = useState<Channel[]>([]);
  useEffect(() => {
    void apiJson<typeof gmail>("/api/integrations/gmail/status").then(setGmail).catch(() => undefined);
    void apiJson<Channel[]>("/api/channels").then(setChannels).catch(() => undefined);
    const onMessage = (event: MessageEvent) => {
      if (event.data === "gmail-connected") {
        void apiJson<typeof gmail>("/api/integrations/gmail/status").then(setGmail);
        void apiJson<Deadline[]>("/api/deadlines").then((items) => { if (items.length) onDeadlinesUpdated(items); });
      }
    };
    const onChannelsUpdated = () => { void apiJson<Channel[]>("/api/channels").then(setChannels); };
    window.addEventListener("message", onMessage);
    window.addEventListener("channels-updated", onChannelsUpdated);
    return () => { window.removeEventListener("message", onMessage); window.removeEventListener("channels-updated", onChannelsUpdated); };
  }, []);
  function connectGmail() { void apiJson<{ url: string }>("/api/integrations/gmail/start").then((data) => { window.open(data.url, "gmail-oauth", "width=560,height=700"); }).catch((error: Error) => notify(error.message)); }
  function testChannel(channel: Channel) { void apiJson("/api/channels/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: channel.kind, address: channel.address, message: "Unstopify test: your reminders are ready." }) }).then(() => notify(`Test sent via ${channel.kind}.`)).catch((error: Error) => notify(error.message)); }
  function syncGmail() { void apiJson<{ message_count: number; deadlines: Deadline[] }>("/api/integrations/gmail/sync", { method: "POST" }).then((data) => { onDeadlinesUpdated(data.deadlines); notify(`Added ${data.message_count} latest Unstop email deadline${data.message_count === 1 ? "" : "s"} to Review inbox.`); }).catch((error: Error) => notify(error.message)); }
  return <section className="panel-section"><p className="eyebrow">Integrations</p><h2>Connect your inbox and channels</h2><p className="panel-copy">Gmail is read-only and only used to find Unstop emails. Telegram uses your bot token and chat ID; WhatsApp uses Meta’s approved Cloud API template.</p><div className="connection-card"><div className="connection-icon gmail">M</div><div className="connection-copy"><strong>Gmail</strong><span>{gmail.connected ? `Connected${gmail.account_email ? ` · ${gmail.account_email}` : ""}` : "Read-only access to Unstop emails"}</span></div>{gmail.connected ? <button className="button button-quiet" onClick={syncGmail}>Sync Unstop</button> : null}<button className="button button-quiet" onClick={connectGmail}>{gmail.connected ? "Reconnect" : "Connect Gmail"}</button></div><div className="connection-card"><div className="connection-icon telegram">✈</div><div className="connection-copy"><strong>Telegram</strong><span>{channels.find((c) => c.kind === "telegram")?.address ?? "Add a chat ID to send reminders"}</span></div>{channels.filter((c) => c.kind === "telegram").map((channel) => <button className="button button-quiet" key={channel.address} onClick={() => testChannel(channel)}>Send test</button>)}<button className="button button-primary" onClick={onAdd}>Add</button></div><div className="connection-card"><div className="connection-icon whatsapp">W</div><div className="connection-copy"><strong>WhatsApp Cloud API</strong><span>{channels.find((c) => c.kind === "whatsapp")?.address ?? "Use E.164 format, e.g. +919876543210"}</span></div>{channels.filter((c) => c.kind === "whatsapp").map((channel) => <button className="button button-quiet" key={channel.address} onClick={() => testChannel(channel)}>Send test</button>)}<button className="button button-primary" onClick={onAdd}>Add</button></div></section>;
}

function Settings({ notify }: { notify: (message: string) => void }) {
  const [autoApprove, setAutoApprove] = useState(false);
  return <section className="panel-section"><p className="eyebrow">Preferences</p><h2>Reminder settings</h2><p className="panel-copy">Choose how Unstopify should protect your attention.</p><div className="settings-card"><label className="setting-row"><span><strong>Default reminders</strong><small>3 days, 1 day, and 3 hours before a deadline</small></span><span className="setting-value">3 offsets</span></label><label className="setting-row"><span><strong>Send time</strong><small>Used for whole-day reminders</small></span><input type="time" defaultValue="09:00" /></label><label className="setting-row"><span><strong>Quiet hours</strong><small>Except reminders within 3 hours of the deadline</small></span><span className="setting-value">23:00 – 07:00</span></label><label className="setting-row"><span><strong>Auto-approve new deadlines</strong><small>Skip the review inbox and use default rules</small></span><input type="checkbox" checked={autoApprove} onChange={(e) => { setAutoApprove(e.target.checked); notify(e.target.checked ? "Auto-approve enabled." : "Review inbox enabled."); }} /></label></div></section>;
}

function ChannelModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<"telegram" | "whatsapp">("telegram");
  const [address, setAddress] = useState("");
  function submit(event: FormEvent) { event.preventDefault(); void apiJson("/api/channels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, address }) }).then(() => { window.dispatchEvent(new Event("channels-updated")); onSaved(); }).catch((error: Error) => window.alert(error.message)); }
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="modal" onSubmit={submit}><div className="modal-header"><div><p className="eyebrow">Real delivery</p><h2>Add a channel</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><label>Channel<select value={kind} onChange={(e) => setKind(e.target.value as "telegram" | "whatsapp")}><option value="telegram">Telegram</option><option value="whatsapp">WhatsApp</option></select></label><label>{kind === "telegram" ? "Telegram chat ID" : "WhatsApp number (E.164)"}<input autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder={kind === "telegram" ? "123456789" : "+919876543210"} required /></label><p className="form-help">{kind === "telegram" ? "Start your bot first, then use the chat ID shown by your bot setup." : "The number must be added and verified in Meta WhatsApp Cloud API first."}</p><div className="modal-footer"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary">Register channel</button></div></form></div>;
}

function AddDeadline({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) { return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form className="modal" onSubmit={(e) => { e.preventDefault(); onAdded(); }}><div className="modal-header"><div><p className="eyebrow">Manual fallback</p><h2>Add a deadline</h2></div><button type="button" className="close-button" onClick={onClose}>×</button></div><label>What is it called?<input autoFocus placeholder="e.g. Hackathon PPT submission" required /></label><div className="form-grid"><label>Type<select defaultValue="submission"><option>Submission</option><option>Quiz</option><option>Registration</option><option>Other</option></select></label><label>Due date<input type="datetime-local" required /></label></div><label>Link <span className="optional">(optional)</span><input type="url" placeholder="https://unstop.com/..." /></label><div className="modal-footer"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary">Add deadline</button></div></form></div>; }

export default App;
