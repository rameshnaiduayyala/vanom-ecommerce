import React from "react";
import { BarChart3, Building2, ShoppingBag } from "lucide-react";

function formatCurrency(value) {
  return `$${Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function ChannelCard({ label, description, channel, icon, className }) {
  return (
    <div className={`rounded-2xl border p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-black text-slate-900">{label}</p>
          <p className="mt-1 text-xs font-medium text-slate-500">{description}</p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/80 shadow-xs">
          {icon}
        </div>
      </div>
      <p className="mt-5 text-2xl font-black tracking-tight text-slate-900">
        {formatCurrency(channel?.revenue)}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-black/5 pt-3 text-xs">
        <div>
          <p className="font-bold text-slate-700">{Number(channel?.orders || 0).toLocaleString()}</p>
          <p className="mt-0.5 text-slate-500">orders</p>
        </div>
        <div>
          <p className="font-bold text-slate-700">{formatCurrency(channel?.averageOrderValue)}</p>
          <p className="mt-0.5 text-slate-500">avg. order</p>
        </div>
      </div>
    </div>
  );
}

export function DashboardChannelSummary({ channels = {}, isLoading = false }) {
  if (isLoading) {
    return <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />;
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
          <BarChart3 className="h-5 w-5" strokeWidth={1.85} />
        </div>
        <div>
          <h3 className="text-base font-bold tracking-tight text-slate-900">Sales by Channel</h3>
          <p className="text-xs font-medium text-slate-500">B2B wholesale and B2C retail performance</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ChannelCard
          label="B2B Wholesale"
          description="Business and commercial orders"
          channel={channels.b2b}
          icon={<Building2 className="h-[22px] w-[22px] text-purple-600" strokeWidth={1.85} />}
          className="border-purple-200 bg-purple-50/60"
        />
        <ChannelCard
          label="B2C Retail"
          description="Direct consumer orders"
          channel={channels.b2c}
          icon={<ShoppingBag className="h-[22px] w-[22px] text-blue-600" strokeWidth={1.85} />}
          className="border-blue-200 bg-blue-50/60"
        />
      </div>
    </section>
  );
}

export default DashboardChannelSummary;
