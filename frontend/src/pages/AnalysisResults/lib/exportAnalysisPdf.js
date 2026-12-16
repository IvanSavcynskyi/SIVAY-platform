import { getFontEmbedCSS, toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { GOOGLE_MAPS_KEY } from '../../../components/GoogleMap/loadGoogleMaps';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_MM = 10;
const BLOCK_GAP_MM = 4;
const MAP_FETCH_TIMEOUT_MS = 4000;
const FONT_EMBED_TIMEOUT_MS = 2500;

/**
 * Завантажує супутниковий знімок поля через Google Static Maps API у вигляді Data URL.
 * Повертає null, якщо ключ не налаштовано, таймаут або Static Maps API недоступний.
 */
export async function fetchStaticMapDataUrl(path) {
  if (!GOOGLE_MAPS_KEY || !Array.isArray(path) || path.length < 3) {
    return null;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), MAP_FETCH_TIMEOUT_MS) : null;

  try {
    const valid = path.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (valid.length < 3) return null;

    const closed = [...valid, valid[0]]
      .map((p) => `${Number(p.lat).toFixed(6)},${Number(p.lng).toFixed(6)}`)
      .join('|');

    const url =
      `https://maps.googleapis.com/maps/api/staticmap` +
      `?size=640x420&scale=2&maptype=satellite` +
      `&path=${encodeURIComponent(`fillcolor:0x19c46338|color:0x19c463ff|weight:3|${closed}`)}` +
      `&key=${encodeURIComponent(GOOGLE_MAPS_KEY)}`;

    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) return null;

    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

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

async function resolveFontEmbedCSS(container) {
  try {
    return await Promise.race([
      getFontEmbedCSS(container),
      new Promise((resolve) => setTimeout(() => resolve(''), FONT_EMBED_TIMEOUT_MS)),
    ]);
  } catch {
    return '';
  }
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

  // Вбудовуємо шрифти один раз для всього контейнера, а не на кожному блоці окремо
  const fontEmbedCSS = await resolveFontEmbedCSS(container);
  const renderOptions = {
    pixelRatio: 1.5,
    quality: 0.92,
    backgroundColor: '#ffffff',
    filter: shouldIncludeNode,
    ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true }),
  };

  let cursorY = MARGIN_MM;
  let hasContent = false;

  for (const block of blocks) {
    const dataUrl = await toJpeg(block, renderOptions);
    const img = await loadImage(dataUrl);
    const imgWidthMm = contentWidth;
    const imgHeightMm = (img.height * imgWidthMm) / img.width;

    if (imgHeightMm <= maxPageContentHeight) {
      if (hasContent && cursorY + imgHeightMm > A4_HEIGHT_MM - MARGIN_MM) {
        pdf.addPage();
        cursorY = MARGIN_MM;
      }
      pdf.addImage(dataUrl, 'JPEG', MARGIN_MM, cursorY, imgWidthMm, imgHeightMm);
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

      const sliceDataUrl = sliceCanvas.toDataURL('image/jpeg', 0.92);
      const sliceHeightMm = currentSlicePx / pxPerMm;

      if (offsetPx > 0) {
        pdf.addPage();
        cursorY = MARGIN_MM;
      }

      pdf.addImage(sliceDataUrl, 'JPEG', MARGIN_MM, cursorY, imgWidthMm, sliceHeightMm);
      cursorY += sliceHeightMm + BLOCK_GAP_MM;
      offsetPx += currentSlicePx;
      hasContent = true;
    }
  }

  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  pdf.save(safeName);
}
