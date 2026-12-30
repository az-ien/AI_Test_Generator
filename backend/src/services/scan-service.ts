import { prisma } from "../database/prisma.js";
import { eventBus, scanChannel } from "../events/event-bus.js";
import { exploreWebsite } from "../exploration/page-explorer.js";

export async function runScan(scanId: string): Promise<void> {
  const scan = await prisma.websiteScan.findUnique({
    where: { id: scanId },
    include: { project: true },
  });
  if (!scan) throw new Error("Scan not found.");

  const channel = scanChannel(scanId);
  await prisma.websiteScan.update({
    where: { id: scanId },
    data: { status: "running", error: null },
  });
  eventBus.publish(channel, { type: "status", message: "Scan started" });

  try {
    const result = await exploreWebsite({ scanId, startUrl: scan.project.url });
    await prisma.websiteScan.update({
      where: { id: scanId },
      data: {
        status: "completed",
        pagesDiscovered: result.pages.length,
        currentUrl: result.pages.at(-1)?.url,
        metadata: JSON.stringify(result),
        completedAt: new Date(),
      },
    });
    eventBus.publish(channel, {
      type: "complete",
      message: `Discovered ${result.pages.length} page(s)`,
      data: { pagesDiscovered: result.pages.length },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scan failed";
    await prisma.websiteScan.update({
      where: { id: scanId },
      data: { status: "failed", error: message, completedAt: new Date() },
    });
    eventBus.publish(channel, { type: "error", message });
  }
}
