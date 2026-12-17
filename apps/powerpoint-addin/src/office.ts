/**
 * Lớp mỏng trên Office.js cho PowerPoint. Mỗi chức năng kiểm tra requirement set trước khi gọi và báo rõ
 * khi phiên bản PowerPoint đang dùng không hỗ trợ (không giả vờ đã chèn).
 *
 * - Chèn ảnh PNG vào slide đang chọn: Common API `setSelectedDataAsync` + CoercionType.Image (ImageCoercion 1.1).
 * - Chèn công thức SVG: CoercionType.XmlSvg (ImageCoercion 1.2).
 * - Thêm slide mới + hộp chữ chỉnh sửa được: PowerPointApi 1.4 (`slides.add`, `shapes.addTextBox`).
 */

export interface Capabilities {
  inPowerPoint: boolean;
  image: boolean;
  svg: boolean;
  slides: boolean;
}

let caps: Capabilities = { inPowerPoint: false, image: false, svg: false, slides: false };

export function readyOffice(): Promise<Capabilities> {
  if (typeof Office === 'undefined') return Promise.resolve(caps); // office.js không tải được (mở ngoài Office hoặc mất mạng)
  return Office.onReady().then((info) => {
    const inPp = info.host === Office.HostType.PowerPoint;
    const sup = (name: string, v: string) => inPp && !!Office.context.requirements?.isSetSupported(name, v);
    caps = { inPowerPoint: inPp, image: sup('ImageCoercion', '1.1'), svg: sup('ImageCoercion', '1.2'), slides: sup('PowerPointApi', '1.4') };
    return caps;
  });
}

const need = (ok: boolean, what: string) => {
  if (!caps.inPowerPoint) throw new Error('Chức năng này chỉ dùng được khi task pane chạy trong PowerPoint.');
  if (!ok) throw new Error(`Phiên bản PowerPoint này chưa hỗ trợ ${what}. Hãy cập nhật Microsoft 365 / PowerPoint.`);
};

function setSelected(data: string, options: Office.SetSelectedDataOptions): Promise<void> {
  return new Promise((resolve, reject) =>
    Office.context.document.setSelectedDataAsync(data, options, (r) =>
      r.status === Office.AsyncResultStatus.Succeeded ? resolve() : reject(new Error(r.error?.message ?? 'PowerPoint từ chối thao tác chèn.')),
    ),
  );
}

/** Kích thước slide 16:9 mặc định của PowerPoint (điểm). PowerPointApi ≤ 1.4 không cho đọc kích thước slide. */
export const SLIDE_PT = { w: 960, h: 540 };

/** Chèn ảnh PNG (data URL) vào slide đang chọn, căn giữa theo chiều rộng cho trước (điểm). */
export async function insertPng(dataUrl: string, widthPt: number, heightPt: number, pos?: { left: number; top: number }) {
  need(caps.image, 'chèn ảnh (ImageCoercion 1.1)');
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  await setSelected(b64, {
    coercionType: Office.CoercionType.Image,
    imageWidth: widthPt,
    imageHeight: heightPt,
    imageLeft: pos?.left ?? (SLIDE_PT.w - widthPt) / 2,
    imageTop: pos?.top ?? (SLIDE_PT.h - heightPt) / 2,
  });
}

/** Chèn SVG (công thức) vào slide đang chọn. */
export async function insertSvg(svg: string, widthPt: number, heightPt: number) {
  need(caps.svg, 'chèn ảnh SVG (ImageCoercion 1.2)');
  await setSelected(svg, {
    coercionType: Office.CoercionType.XmlSvg,
    imageWidth: widthPt,
    imageHeight: heightPt,
    imageLeft: (SLIDE_PT.w - widthPt) / 2,
    imageTop: (SLIDE_PT.h - heightPt) / 2,
  });
}

export interface TextBoxSpec {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  size: number;
  bold?: boolean;
  color?: string;
}

/** Thêm slide mới ở cuối bài, đặt các hộp chữ, rồi chuyển tới slide đó. Trả về số thứ tự slide (1-based). */
export async function addSlideWithText(boxes: TextBoxSpec[]): Promise<number> {
  need(caps.slides, 'thêm slide và hộp chữ (PowerPointApi 1.4)');
  const index = await PowerPoint.run(async (ctx) => {
    ctx.presentation.slides.add();
    await ctx.sync();
    const slides = ctx.presentation.slides;
    slides.load('items');
    await ctx.sync();
    const slide = slides.items[slides.items.length - 1]!;
    for (const b of boxes) {
      const shape = slide.shapes.addTextBox(b.text, { left: b.left, top: b.top, width: b.width, height: b.height });
      shape.textFrame.textRange.font.size = b.size;
      shape.textFrame.textRange.font.bold = !!b.bold;
      shape.textFrame.textRange.font.color = b.color ?? '#0B1F3A';
      shape.textFrame.wordWrap = true;
    }
    await ctx.sync();
    return slides.items.length;
  });
  await new Promise<void>((resolve) => Office.context.document.goToByIdAsync(index, Office.GoToType.Index, () => resolve()));
  return index;
}
