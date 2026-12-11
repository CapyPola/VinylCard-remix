import { PDFDocument } from "pdf-lib";
import { type VinylCardData } from "../types/card";
import { exportA4SheetToLosslessPng } from "./cardExporter";
import type { SheetOrientation } from "./sheetLayout";

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

/**
 * Generates an A4 (210x297mm or 297x210mm) high-resolution PDF matching the A4 preview &
 * lossless PNG 100%, supporting multi-card auto packing and per-card purchase flap state.
 */
export async function exportCardToEditablePdf(
  cards: VinylCardData[],
  options: {
    orientation?: SheetOrientation;
    includePurchaseInfo?: boolean;
  } = {}
): Promise<Blob> {
  const { orientation = "portrait", includePurchaseInfo } = options;
  const primary = cards[0];
  const pageWidthMm = orientation === "landscape" ? A4_HEIGHT_MM : A4_WIDTH_MM;
  const pageHeightMm = orientation === "landscape" ? A4_WIDTH_MM : A4_HEIGHT_MM;

  const pngBlob = await exportA4SheetToLosslessPng(cards, {
    targetWidthPx: 4960,
    orientation,
    includePurchaseInfo,
  });

  const arrayBuffer = await pngBlob.arrayBuffer();
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(primary?.title || "SleeveNote Vinyl Card");
  pdfDoc.setSubject("Archival Vinyl Sleeve Information Card (A4)");
  pdfDoc.setCreator("SleeveNote");

  const pdfImage = await pdfDoc.embedPng(arrayBuffer);
  const page = pdfDoc.addPage([pageWidthMm * MM_TO_PT, pageHeightMm * MM_TO_PT]);
  page.drawImage(pdfImage, {
    x: 0,
    y: 0,
    width: pageWidthMm * MM_TO_PT,
    height: pageHeightMm * MM_TO_PT,
  });

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
}
