import cron from "node-cron";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { buildWeeklyStockReport } from "../modules/inventory/stockReport.service.js";
import { buildStockReportExcel } from "../modules/inventory/stockReport.excel.js";
import { sendWeeklyStockReportEmail } from "../email/email.service.js";

let scheduledTask = null;

/**
 * Resolves email recipients for a weekly stock report.
 * Priority:
 *  1. Explicit overrideRecipients argument (for manual trigger / tests)
 *  2. STOCK_REPORT_RECIPIENTS env variable (comma-separated emails)
 *  3. Active SUPERADMIN / INVENTORY_MANAGER users in the organization
 */
export async function resolveStockReportRecipients(organizationId, overrideRecipients = null) {
  if (Array.isArray(overrideRecipients) && overrideRecipients.length > 0) {
    return [...new Set(overrideRecipients.map((e) => String(e).trim()).filter(Boolean))];
  }

  if (Array.isArray(env.stockReportRecipients) && env.stockReportRecipients.length > 0) {
    return [...new Set(env.stockReportRecipients.map((e) => String(e).trim()).filter(Boolean))];
  }

  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      email: { not: "" },
      OR: [
        { role: { in: ["SUPERADMIN", "INVENTORY_MANAGER"] } },
        {
          memberships: {
            some: {
              organizationId,
              role: { in: ["SUPERADMIN", "COMPANY_ADMIN", "INVENTORY_MANAGER"] },
            },
          },
        },
      ],
    },
    select: { email: true },
  });

  return [...new Set(users.map((u) => u.email?.trim()).filter(Boolean))];
}

/**
 * Runs the weekly stock report job once for a specific organization
 * (or for all organizations when organizationId is omitted).
 */
export async function runWeeklyStockReportJob({ organizationId = null, overrideRecipients = null } = {}) {
  const organizations = organizationId
    ? await prisma.organization.findMany({ where: { id: organizationId }, select: { id: true, name: true } })
    : await prisma.organization.findMany({ select: { id: true, name: true } });

  const results = [];

  for (const org of organizations) {
    const recipients = await resolveStockReportRecipients(org.id, overrideRecipients);
    if (recipients.length === 0) {
      results.push({ organizationId: org.id, organizationName: org.name, skipped: true, reason: "No recipients configured" });
      continue;
    }

    const report = await buildWeeklyStockReport(org.id);
    const excelBuffer = await buildStockReportExcel(report);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const excelFilename = `vanom-weekly-report-${dateStamp}.xlsx`;

    await sendWeeklyStockReportEmail({
      to: recipients,
      report,
      excelBuffer,
      excelFilename,
    });

    results.push({
      organizationId: org.id,
      organizationName: org.name,
      sent: true,
      recipients,
      summary: report.summary,
    });
  }

  return results;
}

/**
 * Starts the cron scheduler (default: Every Friday at 9:00 AM).
 * Safely gated by ENABLE_WEEKLY_STOCK_REPORT=true in .env.
 */
export function startWeeklyStockReportScheduler(logger = console) {
  if (!env.enableWeeklyStockReport) {
    logger.info?.("[WeeklyStockReport] Scheduler disabled (set ENABLE_WEEKLY_STOCK_REPORT=true to enable).");
    return null;
  }

  const expression = env.stockReportCron || "0 9 * * 5";
  const timezone = env.stockReportTimezone || "America/New_York";

  if (!cron.validate(expression)) {
    logger.error?.(`[WeeklyStockReport] Invalid cron expression: "${expression}"`);
    return null;
  }

  if (scheduledTask) {
    scheduledTask.stop();
  }

  scheduledTask = cron.schedule(
    expression,
    async () => {
      try {
        logger.info?.("[WeeklyStockReport] Running scheduled Friday stock report job...");
        const results = await runWeeklyStockReportJob();
        logger.info?.(`[WeeklyStockReport] Completed for ${results.length} organization(s).`);
      } catch (err) {
        logger.error?.(`[WeeklyStockReport] Job failed: ${err.message}`);
      }
    },
    { timezone }
  );

  logger.info?.(`[WeeklyStockReport] Scheduler started ("${expression}", tz: ${timezone}).`);
  return scheduledTask;
}

export function stopWeeklyStockReportScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
