import type { Booking } from '../types';
import { formatDisplayDate, formatExactDateTime, formatHourRange } from './validation';

const CARD_WIDTH = 540;
const OUTER_PAD = 24;
const INNER_PAD = 28;
const CANVAS_WIDTH = CARD_WIDTH + OUTER_PAD * 2;
const SCALE = 2;

const COLORS = {
  backdrop: '#EAF2FA',
  cardBg: '#FFFFFF',
  cardBorder: '#C7DAEC',
  navy: '#072B5C',
  navyDeep: '#03152E',
  navyMuted: '#3B5677',
  tangerine: '#D45D00',
  limeBg: '#ECFCCB',
  limeBorder: '#A3D154',
  limeText: '#3F6212',
  iceBg: '#F4F8FC',
  divider: '#DCE8F5',
  white: '#FFFFFF',
  headerSub: '#D7E8F8',
  headerDim: '#B4CCE6',
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function drawBottomRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

async function waitForFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 400);
      }),
    ]);
  } catch {
    // Proceed with fallback system fonts if font readiness fails
  }
}

export async function renderConfirmedBookingPassCanvas(booking: Booking): Promise<HTMLCanvasElement> {
  await waitForFontsReady();

  const sortedSlots = [...booking.slots].sort(
    (a, b) => a.courtName.localeCompare(b.courtName) || a.hour - b.hour,
  );
  const contentWidth = CARD_WIDTH - INNER_PAD * 2;
  const trimmedNotes = (booking.notes || '').trim();

  // Pre-measure wrapped lines using an offscreen measurement context
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Could not initialize image renderer.');
  }

  mctx.font = '600 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const noteLines = trimmedNotes ? wrapLines(mctx, `Notes: ${trimmedNotes}`, contentWidth - 24) : [];

  mctx.font = '700 17px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const playerNameLines = wrapLines(mctx, booking.playerName || 'Guest Player', contentWidth * 0.56);

  // Layout section heights
  const headerHeight = 122;
  const statusBannerHeight = 52;
  const detailsBlockHeight = Math.max(76, 40 + playerNameLines.length * 22 + 22);
  const slotsHeaderHeight = 32;
  const slotRowHeight = 44;
  const slotRowGap = 8;
  const slotsHeight =
    slotsHeaderHeight +
    sortedSlots.length * slotRowHeight +
    Math.max(0, sortedSlots.length - 1) * slotRowGap;
  const notesHeight = noteLines.length > 0 ? 16 + noteLines.length * 18 + 20 : 0;
  const hasSystemFee = Number(booking.systemFee) > 0;
  const paymentRowsHeight = (hasSystemFee ? 3 : 2) * 24 + 14 + 34;
  const footerHeight = 82;

  const cardHeight =
    headerHeight +
    20 +
    statusBannerHeight +
    22 +
    detailsBlockHeight +
    20 +
    slotsHeight +
    notesHeight +
    26 +
    paymentRowsHeight +
    22 +
    footerHeight;

  const canvasHeight = cardHeight + OUTER_PAD * 2;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH * SCALE;
  canvas.height = canvasHeight * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image renderer.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'alphabetic';

  // Outer backdrop
  ctx.fillStyle = COLORS.backdrop;
  ctx.fillRect(0, 0, CANVAS_WIDTH, canvasHeight);

  const cardX = OUTER_PAD;
  const cardY = OUTER_PAD;
  const cardRadius = 22;

  // Card drop shadow & base
  ctx.save();
  ctx.shadowColor = 'rgba(3, 21, 46, 0.14)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, cardX, cardY, CARD_WIDTH, cardHeight, cardRadius);
  ctx.fillStyle = COLORS.cardBg;
  ctx.fill();
  ctx.restore();

  // Header band
  ctx.save();
  drawTopRoundedRect(ctx, cardX, cardY, CARD_WIDTH, headerHeight, cardRadius);
  ctx.fillStyle = COLORS.navy;
  ctx.fill();
  ctx.clip();

  // Subtle geometric court line motif on top-right
  ctx.strokeStyle = 'rgba(215, 232, 248, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cardX + CARD_WIDTH - 156, cardY + 18, 128, 72);
  ctx.beginPath();
  ctx.moveTo(cardX + CARD_WIDTH - 92, cardY + 14);
  ctx.lineTo(cardX + CARD_WIDTH - 92, cardY + 94);
  ctx.moveTo(cardX + CARD_WIDTH - 114, cardY + 18);
  ctx.lineTo(cardX + CARD_WIDTH - 114, cardY + 90);
  ctx.moveTo(cardX + CARD_WIDTH - 70, cardY + 18);
  ctx.lineTo(cardX + CARD_WIDTH - 70, cardY + 90);
  ctx.stroke();

  // Tangerine accent stripe at bottom of header
  ctx.fillStyle = COLORS.tangerine;
  ctx.fillRect(cardX, cardY + headerHeight - 4, CARD_WIDTH, 4);

  // Header typography
  ctx.fillStyle = COLORS.white;
  ctx.font = '800 24px "Fraunces", Georgia, serif';
  ctx.fillText('THE COURTSIDE', cardX + INNER_PAD, cardY + 46);

  ctx.fillStyle = COLORS.headerSub;
  ctx.font = '700 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('Official Confirmed Booking Pass', cardX + INNER_PAD, cardY + 70);

  ctx.fillStyle = COLORS.headerDim;
  ctx.font = '500 11.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Diversion Rd. Colon Prk. 6, Maasim, Sarangani Prov.',
    cardX + INNER_PAD,
    cardY + 94,
  );
  ctx.restore();

  let cursorY = cardY + headerHeight + 20;
  const contentX = cardX + INNER_PAD;

  // Confirmed Status + Reference ID Strip
  drawRoundedRect(ctx, contentX, cursorY, contentWidth, statusBannerHeight, 14);
  ctx.fillStyle = COLORS.limeBg;
  ctx.fill();
  ctx.strokeStyle = COLORS.limeBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Check circle inside status strip
  const badgeCenterX = contentX + 24;
  const badgeCenterY = cursorY + statusBannerHeight / 2;
  ctx.beginPath();
  ctx.arc(badgeCenterX, badgeCenterY, 10, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.limeText;
  ctx.fill();

  ctx.strokeStyle = COLORS.white;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(badgeCenterX - 4.5, badgeCenterY);
  ctx.lineTo(badgeCenterX - 1.2, badgeCenterY + 3.4);
  ctx.lineTo(badgeCenterX + 4.8, badgeCenterY - 3.2);
  ctx.stroke();

  ctx.fillStyle = COLORS.limeText;
  ctx.font = '800 12.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('CONFIRMED · READY FOR CHECK-IN', contentX + 42, cursorY + 31);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.navyDeep;
  ctx.font = '800 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(booking.id, contentX + contentWidth - 16, cursorY + 31);
  ctx.textAlign = 'left';

  cursorY += statusBannerHeight + 22;

  // Player & Play Date Row
  const leftColWidth = contentWidth * 0.56;

  ctx.fillStyle = COLORS.navyMuted;
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('PLAYER', contentX, cursorY + 12);

  ctx.textAlign = 'right';
  ctx.fillText('PLAY DATE', contentX + contentWidth, cursorY + 12);
  ctx.textAlign = 'left';

  ctx.fillStyle = COLORS.navyDeep;
  ctx.font = '700 17px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  playerNameLines.forEach((line, idx) => {
    ctx.fillText(truncateText(ctx, line, leftColWidth), contentX, cursorY + 35 + idx * 22);
  });

  const phoneY = cursorY + 35 + playerNameLines.length * 22;
  ctx.fillStyle = COLORS.navyMuted;
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(booking.phone || '—', contentX, phoneY);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.navyDeep;
  ctx.font = '800 17px "Fraunces", Georgia, serif';
  ctx.fillText(formatDisplayDate(booking.date), contentX + contentWidth, cursorY + 35);

  ctx.fillStyle = COLORS.navyMuted;
  ctx.font = '600 12.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${sortedSlots.length} hour${sortedSlots.length === 1 ? '' : 's'} reserved`,
    contentX + contentWidth,
    cursorY + 56,
  );
  ctx.textAlign = 'left';

  cursorY += detailsBlockHeight;

  // Hairline divider
  ctx.strokeStyle = COLORS.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(contentX, cursorY);
  ctx.lineTo(contentX + contentWidth, cursorY);
  ctx.stroke();

  cursorY += 20;

  // Reserved Schedule section
  ctx.fillStyle = COLORS.navyMuted;
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('RESERVED COURTS & SCHEDULE', contentX, cursorY + 12);
  cursorY += slotsHeaderHeight;

  sortedSlots.forEach((slot, index) => {
    const rowY = cursorY + index * (slotRowHeight + slotRowGap);
    drawRoundedRect(ctx, contentX, rowY, contentWidth, slotRowHeight, 12);
    ctx.fillStyle = COLORS.iceBg;
    ctx.fill();
    ctx.strokeStyle = COLORS.divider;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COLORS.navyDeep;
    ctx.font = '800 14px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillText(slot.courtName, contentX + 16, rowY + 27);

    const courtTextWidth = ctx.measureText(slot.courtName).width;
    ctx.fillStyle = COLORS.navyMuted;
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillText(`·  ${formatHourRange(slot.hour)}`, contentX + 24 + courtTextWidth, rowY + 27);

    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.navy;
    ctx.font = '800 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`₱${slot.rate}`, contentX + contentWidth - 16, rowY + 27);
    ctx.textAlign = 'left';
  });

  cursorY +=
    sortedSlots.length * slotRowHeight + Math.max(0, sortedSlots.length - 1) * slotRowGap;

  // Optional Notes
  if (noteLines.length > 0) {
    cursorY += 16;
    const boxH = noteLines.length * 18 + 20;
    drawRoundedRect(ctx, contentX, cursorY, contentWidth, boxH, 12);
    ctx.fillStyle = '#FFF9F2';
    ctx.fill();
    ctx.strokeStyle = '#F5D8BC';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COLORS.navyDeep;
    ctx.font = '600 12.5px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, contentX + 12, cursorY + 22 + idx * 18);
    });
    cursorY += boxH;
  }

  cursorY += 26;

  // Ticket perforation divider with subtle side notches
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 14, cursorY);
  ctx.lineTo(cardX + CARD_WIDTH - 14, cursorY);
  ctx.stroke();
  ctx.restore();

  // Left and right semi-circle ticket notches
  ctx.fillStyle = COLORS.backdrop;
  ctx.beginPath();
  ctx.arc(cardX, cursorY, 10, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cardX + CARD_WIDTH, cursorY, 10, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.fill();

  cursorY += 20;

  // Payment Summary rows
  const drawSummaryRow = (label: string, value: string, bold = false) => {
    ctx.fillStyle = bold ? COLORS.navyDeep : COLORS.navyMuted;
    ctx.font = bold
      ? '800 16px "Fraunces", Georgia, serif'
      : '600 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    ctx.fillText(label, contentX, cursorY);

    ctx.textAlign = 'right';
    ctx.fillStyle = bold ? COLORS.navy : COLORS.navyDeep;
    ctx.font = bold
      ? '800 20px "Fraunces", Georgia, serif'
      : '700 13.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(value, contentX + contentWidth, cursorY);
    ctx.textAlign = 'left';
  };

  drawSummaryRow('Payment Method', booking.paymentMethod || 'GCash');
  cursorY += 24;
  drawSummaryRow('Court Subtotal', `₱${booking.subtotal}`);
  cursorY += 24;
  if (hasSystemFee) {
    drawSummaryRow('System Usage Fee', `₱${booking.systemFee}`);
    cursorY += 24;
  }

  cursorY += 6;
  drawSummaryRow('Total Paid', `₱${booking.total}`, true);
  cursorY += 28;

  // Footer strip
  drawBottomRoundedRect(ctx, cardX, cardY + cardHeight - footerHeight, CARD_WIDTH, footerHeight, cardRadius);
  ctx.fillStyle = COLORS.iceBg;
  ctx.fill();

  ctx.strokeStyle = COLORS.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY + cardHeight - footerHeight);
  ctx.lineTo(cardX + CARD_WIDTH, cardY + cardHeight - footerHeight);
  ctx.stroke();

  const footerTop = cardY + cardHeight - footerHeight;
  ctx.fillStyle = COLORS.navyDeep;
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Present this confirmed pass to the court admin upon arrival.',
    contentX,
    footerTop + 28,
  );

  ctx.fillStyle = COLORS.navyMuted;
  ctx.font = '500 11px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Please arrive 10 mins early  ·  Booked ${formatExactDateTime(booking.createdAt)}  ·  +639952663262`,
    contentX,
    footerTop + 50,
  );

  // Subtle card outer border
  drawRoundedRect(ctx, cardX, cardY, CARD_WIDTH, cardHeight, cardRadius);
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  return canvas;
}

export async function downloadConfirmedBookingPassPng(booking: Booking): Promise<string> {
  const canvas = await renderConfirmedBookingPassCanvas(booking);
  const safeId = (booking.id || 'booking').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `the-courtside-pass-${safeId}.png`;

  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((result) => resolve(result), 'image/png');
    } else {
      resolve(null);
    }
  });

  const link = document.createElement('a');
  link.download = filename;

  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } else {
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return filename;
}
