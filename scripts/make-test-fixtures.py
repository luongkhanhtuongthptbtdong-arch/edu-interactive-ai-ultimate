"""Tạo tài liệu mẫu (DOCX/PPTX/PDF) cho kiểm thử trích văn bản. Chạy: python3 scripts/make-test-fixtures.py"""
from pathlib import Path
import docx
from pptx import Presentation
from pptx.util import Inches
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

out = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
out.mkdir(parents=True, exist_ok=True)

d = docx.Document()
d.add_heading("Bài 3: Hàm số bậc hai", 1)
d.add_paragraph("Hàm số bậc hai có dạng y = ax² + bx + c với a ≠ 0.")
d.save(out / "sample.docx")

p = Presentation()
for title, body in [("Phương trình bậc hai", "Δ = b² − 4ac"), ("Ví dụ", "Giải x² − 5x + 6 = 0")]:
    s = p.slides.add_slide(p.slide_layouts[1])
    s.shapes.title.text = title
    s.placeholders[1].text = body
    s.notes_slide.notes_text_frame.text = f"Ghi chú cho {title}"
p.save(out / "sample.pptx")

font = next((f for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"] if Path(f).exists()), None)
c = canvas.Canvas(str(out / "sample.pdf"), pagesize=A4)
if font:
    pdfmetrics.registerFont(TTFont("DejaVu", font))
    c.setFont("DejaVu", 14)
c.drawString(72, 760, "Trang 1: Định lí Pi-ta-go a² + b² = c²")
c.showPage()
if font:
    c.setFont("DejaVu", 14)
c.drawString(72, 760, "Trang 2: Bài tập vận dụng")
c.save()
print("fixtures ->", out)

# Ảnh chụp đề bài (PNG) cho kiểm thử OCR ngoại tuyến
from PIL import Image, ImageDraw, ImageFont
img = Image.new("RGB", (1400, 360), "white")
dr = ImageDraw.Draw(img)
fnt = ImageFont.truetype(font or "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 44)
for i, line in enumerate(["Bài 1. Cho tam giác ABC vuông tại A,", "biết AB = 6 cm và AC = 8 cm.", "Tính độ dài cạnh BC."]):
    dr.text((40, 40 + i * 100), line, fill="black", font=fnt)
img.save(out / "problem.png")
