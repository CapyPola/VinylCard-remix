import { PDFDocument } from "pdf-lib";
import { type VinylCardData } from "../types/card";
import { exportA4SheetToLosslessPng } from "./cardExporter";

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

/**
 * Generates an A4 (210x297mm) high-resolution PDF matching the A4 preview & lossless PNG
 * 100%, supporting 1 or 2 cards in exact left-to-right order, unified card height/fold line,
 * and global purchase-info switch (without rulers).
 */
export async function exportCardToEditablePdf(
  cards: VinylCardData[],
  options: {
    includePurchaseInfo: boolean;
  }
): Promise<Blob> {
  const { includePurchaseInfo } = options;
  const primary = cards[0];

  const pngBlob = await exportA4SheetToLosslessPng(cards, {
    targetWidthPx: 4960,
    includePurchaseInfo,
  });

  const arrayBuffer = await pngBlob.arrayBuffer();
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(primary.title || "SleeveNote Vinyl Card");
  pdfDoc.setSubject("Archival Vinyl Sleeve Information Card (A4)");
  pdfDoc.setCreator("SleeveNote");

  const pdfImage = await pdfDoc.embedPng(arrayBuffer);
  const page = pdfDoc.addPage([A4_WIDTH_MM * MM_TO_PT, A4_HEIGHT_MM * MM_TO_PT]);
  page.drawImage(pdfImage, {
    x: 0,
    y: 0,
    width: A4_WIDTH_MM * MM_TO_PT,
    height: A4_HEIGHT_MM * MM_TO_PT,
  });

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
}
