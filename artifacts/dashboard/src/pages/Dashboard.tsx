import { useState } from "react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { Users, MessageSquare, Mic, TrendingUp, RefreshCw } from "lucide-react";
import {
  useGetStatsOverview,
  useGetMessagesByDay,
  useGetTopChannels,
  useGetTopChatters,
  useGetVoiceLeaderboard,
  useGetMemberGrowth,
} from "@workspace/api-client-react";

// ── Config ────────────────────────────────────────────────────────────────────
const GUILD_ID = import.meta.env.VITE_GUILD_ID || "YOUR_GUILD_ID";
const CHART_COLORS = ["#5865F2", "#57F287", "#FEE75C", "#ED4245", "#EB459E"];

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}
function fmtMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
function shortId(id: string): string {
  return `…${id.slice(-6)}`;
}

// ── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: string; sub?: string; color: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 flex items-start gap-4">
      <div className="p-2 rounded-lg" style={{ background: color + "22" }}>
        <Icon size={22} style={{ color }} />
      </div>
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold mt-0.5">{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ── Tab ───────────────────────────────────────────────────────────────────────
function Tab({ id, active, label, onClick }: {
  id: string; active: boolean; label: string; onClick: (id: string) => void;
}) {
  return (
    <button
      onClick={() => onClick(id)}
      className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground hover:bg-accent"
      }`}
    >
      {label}
    </button>
  );
}

// ── Leaderboard Row ───────────────────────────────────────────────────────────
function LeaderboardRow({ rank, id, value, label }: {
  rank: number; id: string; value: string; label: string;
}) {
  const medalColors = ["#FFD700", "#C0C0C0", "#CD7F32"];
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-border last:border-0">
      <span
        className="w-6 text-center text-sm font-bold"
        style={{ color: rank <= 3 ? medalColors[rank - 1] : "hsl(215 20% 65%)" }}
      >
        {rank}
      </span>
      <div className="w-8 h-8 rounded-full bg-accent flex items-center justify-center text-xs font-mono text-muted-foreground">
        {id.slice(-2)}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">User {shortId(id)}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
      <span className="text-sm font-bold text-primary">{value}</span>
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [tab, setTab] = useState("overview");
  const [days, setDays] = useState(30);
  const [refreshKey, setRefreshKey] = useState(0);

  const overview = useGetStatsOverview(GUILD_ID, { query: { queryKey: ["overview", refreshKey] } });
  const daily = useGetMessagesByDay(GUILD_ID, { days }, { query: { queryKey: ["daily", days, refreshKey] } });
  const channels = useGetTopChannels(GUILD_ID, { limit: 10, days }, { query: { queryKey: ["channels", days, refreshKey] } });
  const chatters = useGetTopChatters(GUILD_ID, { limit: 10, days }, { query: { queryKey: ["chatters", days, refreshKey] } });
  const voice = useGetVoiceLeaderboard(GUILD_ID, { limit: 10 }, { query: { queryKey: ["voice", refreshKey] } });
  const growth = useGetMemberGrowth(GUILD_ID, { days }, { query: { queryKey: ["growth", days, refreshKey] } });

  const ov = overview.data;
  const isLoading = overview.isLoading;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-white font-bold text-sm">S</div>
            <div>
              <h1 className="font-semibold text-base">Server Stats</h1>
              <p className="text-xs text-muted-foreground">Dashboard · Real-time analytics</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <select
              className="text-sm bg-accent border border-border rounded-lg px-3 py-1.5 text-foreground"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
              <option value={60}>Last 60 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <button
              onClick={() => setRefreshKey((k) => k + 1)}
              className="flex items-center gap-2 text-sm bg-accent hover:bg-border border border-border rounded-lg px-3 py-1.5 transition-colors"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            icon={MessageSquare} label={`Messages (${days}d)`}
            value={isLoading ? "—" : fmt(ov?.messages30d ?? 0)}
            color="#5865F2"
          />
          <StatCard
            icon={Mic} label="Total Voice Time"
            value={isLoading ? "—" : fmtMinutes(ov?.voiceMinutesTotal ?? 0)}
            color="#57F287"
          />
          <StatCard
            icon={Users} label={`Joins (${days}d)`}
            value={isLoading ? "—" : fmt(ov?.joins30d ?? 0)}
            sub={`${ov?.leaves30d ?? 0} left`}
            color="#FEE75C"
          />
          <StatCard
            icon={TrendingUp} label="Net Growth"
            value={isLoading ? "—" : `${(ov?.joins30d ?? 0) - (ov?.leaves30d ?? 0) >= 0 ? "+" : ""}${(ov?.joins30d ?? 0) - (ov?.leaves30d ?? 0)}`}
            sub={`${days}d net change`}
            color="#EB459E"
          />
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-border pb-3">
          {["overview", "messages", "voice", "members"].map((t) => (
            <Tab key={t} id={t} active={tab === t} label={t.charAt(0).toUpperCase() + t.slice(1)} onClick={setTab} />
          ))}
        </div>

        {/* Overview Tab */}
        {tab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Message activity chart */}
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-4">📊 Message Activity</h3>
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={daily.data ?? []}>
                  <defs>
                    <linearGradient id="msgGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#5865F2" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#5865F2" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v) => [fmt(Number(v)), "Messages"]} />
                  <Area type="monotone" dataKey="messages" stroke="#5865F2" fill="url(#msgGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Member growth chart */}
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-4">👥 Member Growth</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={growth.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="joins" name="Joins" fill="#57F287" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="leaves" name="Leaves" fill="#ED4245" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Top chatters */}
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-3">💬 Top Chatters</h3>
              <div>
                {(chatters.data ?? []).slice(0, 8).map((u, i) => (
                  <LeaderboardRow
                    key={u.userId}
                    rank={i + 1}
                    id={u.userId}
                    value={fmt(u.messages) + " msgs"}
                    label={`${days}d activity`}
                  />
                ))}
                {!chatters.data?.length && <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>}
              </div>
            </div>

            {/* Voice leaderboard */}
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-3">🎙️ Voice Leaderboard</h3>
              <div>
                {(voice.data ?? []).slice(0, 8).map((u, i) => (
                  <LeaderboardRow
                    key={u.userId}
                    rank={i + 1}
                    id={u.userId}
                    value={fmtMinutes(u.minutes)}
                    label="total voice time"
                  />
                ))}
                {!voice.data?.length && <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>}
              </div>
            </div>
          </div>
        )}

        {/* Messages Tab */}
        {tab === "messages" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-4">📈 Messages per Day</h3>
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={daily.data ?? []}>
                  <defs>
                    <linearGradient id="msgGrad2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#5865F2" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#5865F2" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => [fmt(Number(v)), "Messages"]} />
                  <Area type="monotone" dataKey="messages" stroke="#5865F2" fill="url(#msgGrad2)" strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-border bg-card p-5">
                <h3 className="font-semibold mb-4">📺 Top Channels</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart layout="vertical" data={(channels.data ?? []).slice(0, 8)} margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={fmt} />
                    <YAxis type="category" dataKey="channelId" tick={{ fontSize: 10 }} tickFormatter={shortId} width={60} />
                    <Tooltip formatter={(v) => [fmt(Number(v)), "Messages"]} labelFormatter={shortId} />
                    <Bar dataKey="messages" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <h3 className="font-semibold mb-3">💬 Top Chatters</h3>
                {(chatters.data ?? []).map((u, i) => (
                  <LeaderboardRow
                    key={u.userId}
                    rank={i + 1}
                    id={u.userId}
                    value={fmt(u.messages) + " msgs"}
                    label={`${days}d`}
                  />
                ))}
                {!chatters.data?.length && <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>}
              </div>
            </div>
          </div>
        )}

        {/* Voice Tab */}
        {tab === "voice" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
              <h3 className="font-semibold mb-4">🎙️ Voice Time Leaderboard (All Time)</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={voice.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="userId" tick={{ fontSize: 10 }} tickFormatter={shortId} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${Math.floor(v / 60)}h`} />
                  <Tooltip
                    formatter={(v) => [fmtMinutes(Number(v)), "Voice Time"]}
                    labelFormatter={shortId}
                  />
                  <Bar dataKey="minutes" fill="#57F287" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-3">🏆 Rankings</h3>
              {(voice.data ?? []).map((u, i) => (
                <LeaderboardRow
                  key={u.userId}
                  rank={i + 1}
                  id={u.userId}
                  value={fmtMinutes(u.minutes)}
                  label="total VC time"
                />
              ))}
              {!voice.data?.length && <p className="text-sm text-muted-foreground text-center py-4">No data yet — voice sessions will appear after members use VC</p>}
            </div>
          </div>
        )}

        {/* Members Tab */}
        {tab === "members" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-4">👥 Member Joins & Leaves</h3>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={growth.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="joins" name="Joins" fill="#57F287" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="leaves" name="Leaves" fill="#ED4245" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="font-semibold mb-4">📊 Net Daily Growth</h3>
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart
                  data={(growth.data ?? []).map((d) => ({ ...d, net: d.joins - d.leaves }))}
                >
                  <defs>
                    <linearGradient id="netGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#57F287" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#57F287" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(v) => [String(v), "Net Change"]} />
                  <Area type="monotone" dataKey="net" stroke="#57F287" fill="url(#netGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
