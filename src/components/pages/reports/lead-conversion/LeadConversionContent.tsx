"use client";

import { ExportDropdown } from "@/components/ui/ExportDropdown";
import { useExportExcel } from "@/hooks/useExportExcel";
import {
  useGetLeadSourcesQuery,
  useGetStageBreakdownQuery,
  useGetStageSummaryQuery,
} from "@/services/reports.api";
import { getStages } from "@/services/stage.service";
import { useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { LeadConversionStats } from "./LeadConversionStats";
import { LeadSourcesChart } from "./LeadSourcesChart";
import { LeadStageBreakdownChart } from "./LeadStageBreakdownChart";

interface Props {
  startDate: string;
  endDate: string;
}

const FALLBACK_STAGES = ["Converted", "Contacted", "Lost"];

export function LeadConversionContent({ startDate, endDate }: Props) {
  const { data: summary, isLoading: summaryLoading } = useGetStageSummaryQuery({
    stageName: "Converted",
    startDate,
    endDate,
  });

  // The backend counts leads per stage NAME, so ask for the stages that really exist instead of a
  // hard-coded list (names that match no stage always come back as zero).
  const [stages, setStages] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    getStages()
      .then((list) => {
        if (cancelled) return;
        // The breakdown endpoint accepts exactly three stage names (StageBreakdownDto), so send
        // three: the preferred ones first, then whatever other stages exist.
        const names = list.map((s) => s.name).filter(Boolean);
        const preferred = FALLBACK_STAGES.filter((n) => names.includes(n));
        const rest = names.filter((n) => !preferred.includes(n));
        setStages([...preferred, ...rest].slice(0, 3));
      })
      .catch(() => {
        if (!cancelled) setStages(FALLBACK_STAGES);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const { data: breakdown, isLoading: breakdownLoading } =
    useGetStageBreakdownQuery({ stages, startDate, endDate }, { skip: stages.length !== 3 });

  const { data: sources, isLoading: sourcesLoading } = useGetLeadSourcesQuery({
    startDate,
    endDate,
  });

  // Prepare data for export
  const exportData = useMemo(() => {
    if (!breakdown) return [];
    return breakdown.map((item) => ({
      stageName: item.stageName,
      count: item.count,
    }));
  }, [breakdown]);

  const exportColumns = useMemo(
    () => [
      { key: "stageName", header: "Stage Name" },
      { key: "count", header: "Lead Count" },
    ],
    [],
  );

  const { handleExport } = useExportExcel({
    data: exportData,
    columns: exportColumns,
    filename: "lead-conversion-report",
  });

  const handleExportCSV = () => {
    // Use the same data but as CSV
    const csvData = exportData
      .map((row) => `${row.stageName},${row.count}`)
      .join("\n");
    const header = "Stage Name,Lead Count\n";
    const blob = new Blob([header + csvData], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lead-conversion-report.csv";
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success("CSV exported successfully");
  };

  if (summaryLoading || breakdownLoading || sourcesLoading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="h-16 bg-gray-200 animate-pulse rounded" />
        <div className="h-[420px] bg-gray-100 animate-pulse rounded" />
      </div>
    );
  }

  if (!summary || !breakdown || !sources) {
    return (
      <div className="text-gray-500 py-10 text-center">
        Failed to load data or no data available.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-between items-center">
        <h3 className="text-[#1A1C21] font-inter text-lg font-semibold">
          Lead Conversion
        </h3>
        <ExportDropdown
          options={[
            { label: "Export as Excel (.xlsx)", onClick: () => handleExport() },
            { label: "Export as CSV (.csv)", onClick: handleExportCSV },
          ]}
        />
      </div>
      <LeadConversionStats summary={summary} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <LeadStageBreakdownChart data={breakdown} />
        </div>
        <LeadSourcesChart data={sources} />
      </div>
    </div>
  );
}
