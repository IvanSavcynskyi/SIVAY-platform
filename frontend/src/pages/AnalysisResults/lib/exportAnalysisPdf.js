import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_MM = 10;
const BLOCK_GAP_MM = 4;

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

function shouldIncludeNode(node) {
  if (!(node instanceof Element)) return true;
  if (node.hasAttribute('data-pdf-ignore')) return false;
  if (node.classList.contains('print:hidden')) return false;
  return true;
}

/**
 * Експортує контейнер результатів аналізу у файл .pdf (A4) та запускає завантаження на пристрій.
 */
export async function exportAnalysisToPdf(container, filename = 'SIVAY-analysis.pdf') {
  if (!container) {
    throw new Error('Контейнер результатів аналізу не знайдено.');
  }

  const contentWidth = A4_WIDTH_MM - MARGIN_MM * 2;
  const maxPageContentHeight = A4_HEIGHT_MM - MARGIN_MM * 2;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const blocks = Array.from(container.children).filter(
    (el) => el instanceof HTMLElement && el.offsetHeight > 0 && shouldIncludeNode(el)
  );

  let cursorY = MARGIN_MM;
  let hasContent = false;

  for (const block of blocks) {
    const dataUrl = await toPng(block, {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      cacheBust: true,
      filter: shouldIncludeNode,
    });

    const img = await loadImage(dataUrl);
    const imgWidthMm = contentWidth;
    const imgHeightMm = (img.height * imgWidthMm) / img.width;

    if (imgHeightMm <= maxPageContentHeight) {
      if (hasContent && cursorY + imgHeightMm > A4_HEIGHT_MM - MARGIN_MM) {
        pdf.addPage();
        cursorY = MARGIN_MM;
      }
      pdf.addImage(dataUrl, 'PNG', MARGIN_MM, cursorY, imgWidthMm, imgHeightMm);
      cursorY += imgHeightMm + BLOCK_GAP_MM;
      hasContent = true;
      continue;
    }

    // Якщо окрема секція довша за одну сторінку A4 — нарізаємо її по сторінках
    if (hasContent && cursorY > MARGIN_MM) {
      pdf.addPage();
      cursorY = MARGIN_MM;
    }

    const pxPerMm = img.width / imgWidthMm;
    const sliceHeightPx = Math.floor(maxPageContentHeight * pxPerMm);
    let offsetPx = 0;

    while (offsetPx < img.height) {
      const currentSlicePx = Math.min(sliceHeightPx, img.height - offsetPx);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = img.width;
      sliceCanvas.height = currentSlicePx;
      const ctx = sliceCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        img,
        0,
        offsetPx,
        img.width,
        currentSlicePx,
        0,
        0,
        img.width,
        currentSlicePx
      );

      const sliceDataUrl = sliceCanvas.toDataURL('image/png');
      const sliceHeightMm = currentSlicePx / pxPerMm;

      if (offsetPx > 0) {
        pdf.addPage();
        cursorY = MARGIN_MM;
      }

      pdf.addImage(sliceDataUrl, 'PNG', MARGIN_MM, cursorY, imgWidthMm, sliceHeightMm);
      cursorY += sliceHeightMm + BLOCK_GAP_MM;
      offsetPx += currentSlicePx;
      hasContent = true;
    }
  }

  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  pdf.save(safeName);
}
