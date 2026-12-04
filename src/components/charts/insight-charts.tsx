"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatInr } from "@/lib/format";

const lakh = (v: number) => (v >= 1e7 ? `${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v));
const MODE_COLORS = ["#b45309", "#0f766e", "#1d4ed8", "#7c3aed", "#9ca3af"];

export function CumulativeSpend({ data, budget }: { data: { date: string; total: number }[]; budget: number | null }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b45309" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#b45309" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
          <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={lakh} domain={[0, (max: number) => Math.max(max, budget ?? 0) * 1.05]} />
          <Tooltip formatter={(v) => formatInr(Number(v))} labelFormatter={(d) => String(d)} />
          {budget ? <ReferenceLine y={budget} stroke="#dc2626" strokeDasharray="6 4" label={{ value: "Budget", position: "insideTopRight", fontSize: 11, fill: "#dc2626" }} /> : null}
          <Area type="monotone" dataKey="total" stroke="#b45309" strokeWidth={2} fill="url(#spendFill)" name="Paid so far" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyBars({ data }: { data: { label: string; paid: number; due: number }[] }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={lakh} />
          <Tooltip formatter={(v, n) => [formatInr(Number(v)), n === "paid" ? "Paid" : "Due"]} />
          <Bar dataKey="paid" stackId="a" fill="#b45309" radius={[0, 0, 0, 0]} />
          <Bar dataKey="due" stackId="a" fill="#fbbf24" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModeDonut({ data }: { data: { name: string; value: number }[] }) {
  if (!data.length) return <p className="text-sm text-muted-foreground">No paid expenses yet.</p>;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
            {data.map((d, i) => <Cell key={d.name} fill={MODE_COLORS[i % MODE_COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v, n) => [formatInr(Number(v)), String(n)]} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
