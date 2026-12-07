import { describe, it, expect } from "vitest";
import { mockActivityLogs } from "./activity-log.mock";
import { mockChatUsers } from "./ai-chatbox.mock";
import { mockCampaigns } from "./campaign.mock";
import { mockDashboardData } from "./dashboard.mock";
import { mockStats, mockTransactions } from "./payment.mock";
import {
  mockStageSummary,
  mockStageBreakdown,
  mockLeadSources,
  mockLeadStageData,
  mockDepositRevenueSummary,
  mockDepositRevenueTrend,
} from "./reports.mock";
import { mockStages } from "./stage.mock";
import { mockTeamMembers, mockTeamRoles, mockPermissions } from "./team.mock";
import { mockCampaignTemplates, mockSavedTemplates } from "./template.mock";

const unique = (xs: string[]) => new Set(xs).size === xs.length;
const hex = /^#[0-9A-Fa-f]{6}$/;
const iso = /^\d{4}-\d{2}-\d{2}/;

describe("activity-log mock", () => {
  it("has unique ids, valid actions and recent ISO timestamps", () => {
    expect(mockActivityLogs.length).toBeGreaterThan(0);
    expect(unique(mockActivityLogs.map((l) => l.id))).toBe(true);
    for (const l of mockActivityLogs) {
      expect(["create", "update", "delete", "invite", "read", "get", "get_section"]).toContain(l.action);
      expect(l.entity).toBeTruthy();
      expect(Number.isNaN(Date.parse(l.createdAt))).toBe(false);
      expect(Date.parse(l.createdAt)).toBeLessThanOrEqual(Date.now());
      expect(l.user?.first_name).toBeTruthy();
    }
  });
});

describe("ai-chatbox mock", () => {
  it("has unique user and session ids, valid labels and ordered senders", () => {
    expect(unique(mockChatUsers.map((u) => u.id))).toBe(true);
    const sessions = mockChatUsers.flatMap((u) => u.sessions);
    expect(unique(sessions.map((s) => s.id))).toBe(true);
    for (const u of mockChatUsers) {
      expect(u.email).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
      expect(u.sessions.length).toBeGreaterThan(0);
    }
    for (const s of sessions) {
      expect(["Normal", "Need Inquiry", "Urgent"]).toContain(s.label);
      expect(s.preview.length).toBeGreaterThan(0);
      expect(s.messages.length).toBeGreaterThan(0);
      for (const m of s.messages) {
        expect(["bot", "user"]).toContain(m.sender);
        expect(m.text.length).toBeGreaterThan(0);
      }
    }
  });

  it("covers every status label at least once", () => {
    const labels = new Set(mockChatUsers.flatMap((u) => u.sessions.map((s) => s.label)));
    expect([...labels].sort()).toEqual(["Need Inquiry", "Normal", "Urgent"]);
  });
});

describe("campaign mock", () => {
  it("has unique ids, valid status/channel, consistent timestamps and non-negative analytics", () => {
    expect(unique(mockCampaigns.map((c) => c.id))).toBe(true);
    for (const c of mockCampaigns) {
      expect(["DRAFT", "SCHEDULED", "RUNNING", "ACTIVE", "COMPLETED", "SUSPENDED"]).toContain(c.status);
      expect(["EMAIL", "SMS", "PUSH"]).toContain(c.channelType);
      expect(c.emailConfig.subject).toBeTruthy();
      expect(c.emailConfig.senderEmail).toMatch(/@/);
      expect(c.tags.length).toBeGreaterThan(0);
      for (const v of Object.values(c.analytics)) expect(v).toBeGreaterThanOrEqual(0);
      expect(c.analytics.DELIVERED).toBeLessThanOrEqual(c.analytics.SENT);
      expect(Date.parse(c.updatedAt)).toBeGreaterThanOrEqual(Date.parse(c.createdAt));
    }
  });

  // A SCHEDULED campaign must carry its send date, or mock mode shows a scheduled campaign with no date.
  it("every SCHEDULED campaign has a scheduledAt", () => {
    for (const c of mockCampaigns) if (c.status === "SCHEDULED") expect(c.scheduledAt).toBeTruthy();
  });
});

describe("dashboard mock", () => {
  it("is a successful response whose trend and distribution add up", () => {
    expect(mockDashboardData.success).toBe(true);
    const { keyMetrics, performanceTrend, statusDistribution } = mockDashboardData.data;
    expect(keyMetrics.totalLeads.current).toBeGreaterThanOrEqual(keyMetrics.newThisWeek.current);
    expect(performanceTrend).toHaveLength(12);
    expect(unique(performanceTrend.map((p) => p.month))).toBe(true);
    for (const p of performanceTrend) expect(p.converted).toBeLessThanOrEqual(p.total);
    expect(statusDistribution.reduce((n, s) => n + s.count, 0)).toBe(keyMetrics.totalLeads.current);
    for (const s of statusDistribution) expect(s.color).toMatch(hex);
  });
});

describe("payment mock", () => {
  it("has unique ids and valid statuses/currency/amounts", () => {
    expect(unique(mockTransactions.map((t) => t.id))).toBe(true);
    expect(unique(mockTransactions.map((t) => t.transactionId))).toBe(true);
    for (const t of mockTransactions) {
      expect(["PAID", "FAILED", "PENDING", "REFUNDED"]).toContain(t.status);
      expect(t.currency).toMatch(/^[A-Z]{3}$/);
      expect(t.amount).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(t.date))).toBe(false);
    }
  });

  it("stats agree with the transactions", () => {
    const paid = mockTransactions.filter((t) => t.status === "PAID");
    const failed = mockTransactions.filter((t) => t.status === "FAILED");
    expect(mockStats.paidDeposits.value).toBe(paid.length);
    expect(mockStats.failed.value).toBe(failed.length);
  });
});

describe("reports mock", () => {
  it("breakdown counts add up to the leads and sources are unique", () => {
    expect(mockStageBreakdown.reduce((n, s) => n + s.count, 0)).toBe(mockStageSummary.totalLeads.current);
    expect(unique(mockStageBreakdown.map((s) => s.stageName))).toBe(true);
    expect(unique(mockLeadSources.map((s) => s.source))).toBe(true);
    for (const s of mockLeadSources) expect(s.count).toBeGreaterThan(0);
  });

  it("monthly series are unique per month, non-negative and aligned", () => {
    expect(mockLeadStageData.map((d) => d.month)).toEqual(mockDepositRevenueTrend.map((d) => d.month));
    expect(unique(mockLeadStageData.map((d) => d.month))).toBe(true);
    for (const d of mockLeadStageData) {
      expect(d.converted).toBeGreaterThanOrEqual(0);
      expect(d.contacted).toBeGreaterThanOrEqual(0);
      expect(d.lost).toBeGreaterThanOrEqual(0);
    }
    for (const d of mockDepositRevenueTrend) expect(d.revenue).toBeGreaterThan(0);
  });

  it("deposit summary percentage matches the period change", () => {
    const { totalDepositRevenue: t, paidDeposits: p } = mockDepositRevenueSummary;
    expect(Math.floor(((t.current - t.lastPeriod) / t.lastPeriod) * 100)).toBe(t.percentageChange);
    expect(Math.floor(((p.current - p.lastPeriod) / p.lastPeriod) * 100)).toBe(p.percentageChange);
    expect(mockStageSummary.totalLeads.percentageChange).toBe(100);
  });
});

describe("stage mock", () => {
  it("has unique ids/names, colours and a contiguous sort order", () => {
    expect(unique(mockStages.map((s) => s.id))).toBe(true);
    expect(unique(mockStages.map((s) => s.name))).toBe(true);
    expect(mockStages.map((s) => s.sort_order)).toEqual([1, 2, 3, 4]);
    for (const s of mockStages) expect(s.color).toMatch(hex);
  });
});

describe("team mock", () => {
  it("members have unique ids/emails and roles that exist", () => {
    expect(mockTeamMembers.length).toBeGreaterThan(0);
    expect(unique(mockTeamMembers.map((m) => m.id))).toBe(true);
    expect(unique(mockTeamMembers.map((m) => m.email))).toBe(true);
    const roleIds = new Set(mockTeamRoles.map((r) => r.id));
    for (const m of mockTeamMembers) {
      expect(m.email).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
      expect(m.createdAt).toMatch(iso);
      expect(typeof m.role).toBe("string");
      if (m.roleId) expect(roleIds.has(m.roleId)).toBe(true);
    }
  });

  it("roles and permissions have unique ids and well-formed names", () => {
    expect(unique(mockTeamRoles.map((r) => r.id))).toBe(true);
    expect(unique(mockTeamRoles.map((r) => r.name))).toBe(true);
    expect(unique(mockPermissions.map((p) => p.id))).toBe(true);
    expect(unique(mockPermissions.map((p) => p.name))).toBe(true);
    for (const p of mockPermissions) {
      expect(p.name).toMatch(/^[a-z_]+:[a-z_]+$/);
      expect(p.module).toBe(p.module.toUpperCase());
    }
  });
});

describe("template mock", () => {
  it("has unique ids, valid enums and html that matches the email body", () => {
    expect(unique(mockCampaignTemplates.map((t) => t.id))).toBe(true);
    for (const t of mockCampaignTemplates) {
      expect(["EMAIL", "SMS", "PUSH"]).toContain(t.type);
      expect(["VISUAL_DRAG_DROP", "RAW_HTML", "PLAIN_TEXT"]).toContain(t.editorType);
      expect(typeof t.isArchived).toBe("boolean");
      expect(t.name).toBeTruthy();
      expect(t.html).toBe(t.emailBody?.htmlContent);
      expect(t.subject).toBe(t.emailBody?.subject);
    }
  });

  it("starts with no saved templates", () => {
    expect(mockSavedTemplates).toEqual([]);
  });
});

// leads.mock.ts and lead-detail.mock.ts are fully commented out (not modules), so TypeScript rejects
// importing them; the "exports nothing" check was removed.
