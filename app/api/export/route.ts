import { buildWorkbook } from "@/lib/workbook";

export const runtime = "nodejs";

/**
 * Downloads everything logged so far as an .xlsx.
 *
 * This is deliberately unauthenticated because in local development there is
 * nobody to authenticate. Put a check here before this goes anywhere public —
 * it exposes every learner's name and transcript.
 */
export async function GET() {
  try {
    const buffer = await buildWorkbook();
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="say-it-${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[export]", err);
    return Response.json({ error: "Could not build the spreadsheet." }, { status: 500 });
  }
}
