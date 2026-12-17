import QRCode from 'qrcode';
import { toStudentQuestion, type Question } from '@edu/ai-engine';
import { mathTextToPlain } from './latex-text';
import { SLIDE_PT, type TextBoxSpec } from './office';

const LETTERS = 'ABCDEF';

/**
 * Hộp chữ cho slide câu hỏi (KHÔNG chứa đáp án — dùng đúng dạng câu hỏi gửi cho học sinh).
 * Công thức được chuyển sang chữ Unicode để giáo viên vẫn sửa được trong PowerPoint.
 */
export function questionSlideBoxes(q: Question, seq: number, rightOrder: number[] | null): TextBoxSpec[] {
  const sq = toStudentQuestion(q, rightOrder ?? undefined);
  const M = 48;
  const W = SLIDE_PT.w - 2 * M;
  const boxes: TextBoxSpec[] = [
    { text: `Câu ${seq}`, left: M, top: 28, width: W, height: 44, size: 28, bold: true, color: '#0B1F3A' },
    { text: mathTextToPlain(sq.stem), left: M, top: 84, width: W, height: 120, size: 24 },
  ];
  let lines: string[] = [];
  switch (sq.type) {
    case 'mcq':
      lines = sq.options.map((o, i) => `${LETTERS[i]}. ${mathTextToPlain(o)}`);
      break;
    case 'true_false':
      lines = sq.statements.map((s, i) => `${'abcdef'[i]}) ${mathTextToPlain(s)}     Đúng ☐   Sai ☐`);
      break;
    case 'short_answer':
      lines = ['Trả lời: ……………………'];
      break;
    case 'fill_blank':
      lines = Array.from({ length: sq.blanks }, (_, i) => `(${i + 1}) ……………………`);
      break;
    case 'essay':
      lines = ['(Câu tự luận — học sinh trả lời trên thiết bị)'];
      break;
    case 'matching':
      boxes.push(
        { text: sq.left.map((l, i) => `${i + 1}. ${mathTextToPlain(l)}`).join('\n'), left: M, top: 220, width: W / 2 - 12, height: 280, size: 22 },
        { text: sq.right.map((r, i) => `${LETTERS[i]}. ${mathTextToPlain(r)}`).join('\n'), left: M + W / 2 + 12, top: 220, width: W / 2 - 12, height: 280, size: 22 },
      );
      return boxes;
  }
  boxes.push({ text: lines.join('\n'), left: M, top: 220, width: W, height: 280, size: 22 });
  return boxes;
}

/** Ảnh PNG 16:9 (1600×900) "Vào lớp": mã phiên lớn + QR + đường dẫn, dùng chèn vào slide. */
export async function joinSlidePng(title: string, code: string, url: string): Promise<string> {
  const W = 1600;
  const H = 900;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0B1F3A';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#F2B705';
  g.fillRect(0, 0, W, 14);
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, url, { margin: 2, width: 560, errorCorrectionLevel: 'M', color: { dark: '#0B1F3AFF', light: '#FFFFFFFF' } });
  g.drawImage(qr, W - 560 - 80, (H - 560) / 2);
  const font = '"Segoe UI", Arial, sans-serif';
  g.fillStyle = '#FFFFFF';
  g.font = `bold 56px ${font}`;
  wrapText(g, title, 80, 150, 820, 66, 2);
  g.fillStyle = '#A8B6CC';
  g.font = `36px ${font}`;
  g.fillText('Mã vào lớp', 80, 340);
  g.fillStyle = '#F2B705';
  g.font = `bold 160px ${font}`;
  g.fillText(code, 80, 500);
  g.fillStyle = '#FFFFFF';
  g.font = `32px ${font}`;
  g.fillText('Quét mã QR hoặc mở:', 80, 610);
  g.font = `bold 34px ${font}`;
  wrapText(g, url, 80, 660, 820, 42, 3);
  return c.toDataURL('image/png');
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) {
  const words = text.split(/(\s+|(?<=\/))/).filter(Boolean);
  let line = '';
  let n = 0;
  for (const w of words) {
    const t = line + w;
    if (g.measureText(t).width > maxW && line) {
      g.fillText(line.trim(), x, y + n * lh);
      if (++n >= maxLines) return;
      line = w.trimStart();
    } else line = t;
  }
  if (line) g.fillText(line.trim(), x, y + n * lh);
}
