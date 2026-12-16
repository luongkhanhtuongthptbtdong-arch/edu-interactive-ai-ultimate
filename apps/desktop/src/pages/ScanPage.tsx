import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Copy, Download, FileQuestion, ImagePlus, ScanLine, Sparkles } from 'lucide-react';
import type { Question } from '@edu/ai-engine';
import { edu, local, type ImageProblemResponse, type OcrResult, type WorkImage } from '../lib/bridge';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';
import { MathText } from '../components/MathText';
import { LibraryPicker } from '../components/LibraryPicker';
import { QuestionEditor } from '../components/QuestionEditor';
import { useAiStatus } from './AiSettingsPage';

const SUBJECTS = ['Toán', 'Vật lí', 'Hóa học', 'Sinh học', 'Ngữ văn', 'Tiếng Anh', 'Lịch sử', 'Địa lí', 'Tin học', 'Khoa học tự nhiên', 'Khác'];

export function ScanPage() {
  const [params] = useSearchParams();
  const [img, setImg] = useState<WorkImage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pickLib, setPickLib] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<{ ok: boolean; reason?: string } | null>(null);
  const [langs, setLangs] = useState<string[]>(['vie', 'eng']);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [text, setText] = useState('');
  const { status: ai } = useAiStatus();
  const [opts, setOpts] = useState({ subject: 'Toán', grade: 9, task: 'transcribe' as 'transcribe' | 'solve', instructions: '', useOcr: true });
  const [aiBusy, setAiBusy] = useState(false);
  const [res, setRes] = useState<ImageProblemResponse | null>(null);
  const [toBank, setToBank] = useState(false);

  useEffect(() => {
    void edu().scan.ocrStatus().then(setOcrStatus);
  }, []);
  const reset = (w: WorkImage | null) => {
    setImg(w);
    setOcr(null);
    setText('');
    setRes(null);
    setMsg(null);
    setErr(null);
  };
  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => {
    const lib = params.get('lib');
    if (lib) void run(async () => reset(await local(edu().scan.imageFromLibrary(lib))));
  }, [params]);

  const recognize = () =>
    run(async () => {
      if (!img) return;
      setOcrBusy(true);
      try {
        const r = await local(edu().scan.recognize(img.imageId, langs));
        setOcr(r);
        setText(r.text);
      } finally {
        setOcrBusy(false);
      }
    });
  const askAi = () =>
    run(async () => {
      if (!img) return;
      setAiBusy(true);
      setRes(null);
      try {
        setRes(
          await local(
            edu().scan.imageProblem(img.imageId, {
              task: opts.task,
              subject: opts.subject,
              grade: opts.grade,
              instructions: opts.instructions || undefined,
              ocrText: opts.useOcr && text.trim() ? text : undefined,
            }),
          ),
        );
      } finally {
        setAiBusy(false);
      }
    });

  const errors = res?.issues.filter((i) => i.severity === 'error') ?? [];
  const warnings = res?.issues.filter((i) => i.severity === 'warning') ?? [];
  const r = res?.result;
  const draft: Question | undefined = r
    ? {
        type: 'short_answer',
        level: 'van_dung',
        stem: r.problem || r.transcription,
        answer: r.solution?.answer ?? '',
        explanation: r.solution ? r.solution.steps.join('\n') : '',
      }
    : undefined;

  return (
    <div>
      <PageHeader
        title="Quét ảnh và nhận dạng văn bản"
        subtitle="Nhận dạng chữ (OCR) chạy ngay trên máy, không cần Internet. Đọc đề có công thức/hình vẽ bằng AI cần Internet và cấu hình AI."
        actions={
          <>
            <button className="btn-primary" onClick={() => void run(async () => { const w = await local(edu().scan.pickImage()); if (w) reset(w); })}>
              <ImagePlus className="h-4 w-4" /> Chọn ảnh
            </button>
            <button className="btn-ghost" onClick={() => setPickLib(true)}><BookOpen className="h-4 w-4" /> Từ thư viện</button>
          </>
        }
      />
      {err && <div className="mb-3"><Alert kind="error">{err}</Alert></div>}
      {msg && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
      {!img ? (
        <div className="card text-sm text-slate-500">Chọn ảnh chụp đề bài, trang sách hoặc tài liệu (PNG/JPEG, tối đa 30 MB). Ảnh chụp thẳng, đủ sáng, chữ rõ sẽ cho kết quả tốt nhất.</div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="card">
            <div className="mb-2 text-sm text-slate-500">{img.fileName} · {img.width}×{img.height}px{img.libraryId ? ' · trong thư viện' : ''}</div>
            <img src={img.preview} alt="Ảnh đang quét" className="max-h-[70vh] w-full rounded-lg border border-slate-200 object-contain dark:border-navy-700" />
          </div>

          <div className="space-y-4">
            <div className="card space-y-3">
              <div className="flex items-center gap-2 font-semibold"><ScanLine className="h-4 w-4" /> Nhận dạng chữ (OCR ngoại tuyến)</div>
              {ocrStatus && !ocrStatus.ok && <Alert kind="error">OCR chưa sẵn sàng: {ocrStatus.reason}</Alert>}
              <div className="flex flex-wrap items-center gap-3 text-sm">
                {[['vie', 'Tiếng Việt'], ['eng', 'Tiếng Anh']].map(([k, l]) => (
                  <label key={k} className="flex items-center gap-1">
                    <input type="checkbox" checked={langs.includes(k!)} onChange={(e) => setLangs(e.target.checked ? [...langs, k!] : langs.filter((x) => x !== k))} /> {l}
                  </label>
                ))}
                <button className="btn-primary ml-auto" onClick={() => void recognize()} disabled={ocrBusy || !langs.length || !ocrStatus?.ok}>
                  {ocrBusy ? <Spinner /> : <ScanLine className="h-4 w-4" />} Nhận dạng chữ
                </button>
              </div>
              {ocr && (
                <>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge tone={ocr.confidence >= 80 ? 'green' : ocr.confidence >= 60 ? 'amber' : 'red'}>Độ tin cậy {ocr.confidence}%</Badge>
                    {ocr.lowConfidenceWords > 0 && <Badge tone="amber">{ocr.lowConfidenceWords} từ cần kiểm tra</Badge>}
                    <Badge>{(ocr.ms / 1000).toFixed(1)} giây</Badge>
                  </div>
                  {ocr.confidence < 60 && <Alert kind="warn">Độ tin cậy thấp — ảnh có thể mờ, nghiêng, chữ viết tay hoặc có nhiều công thức. Hãy đối chiếu kỹ hoặc dùng "Đọc đề bằng AI".</Alert>}
                  <textarea className="input min-h-48 text-sm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Văn bản nhận dạng" />
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-ghost" onClick={() => void run(async () => { await navigator.clipboard.writeText(text); setMsg('Đã sao chép văn bản.'); })}><Copy className="h-4 w-4" /> Sao chép</button>
                    <button className="btn-ghost" onClick={() => void run(async () => { const p = await local(edu().saveExport('txt', img.fileName.replace(/\.[^.]+$/, ''), text)); if (p) setMsg(`Đã lưu ${p}`); })}><Download className="h-4 w-4" /> Lưu .txt</button>
                    <button className="btn-ghost" onClick={() => void run(async () => { const item = await local(edu().scan.saveToLibrary(img.imageId, text, { title: img.fileName.replace(/\.[^.]+$/, '') })); setImg({ ...img, libraryId: item.id }); setMsg('Đã lưu ảnh và văn bản vào thư viện (tìm kiếm được theo nội dung).'); })}>
                      <BookOpen className="h-4 w-4" /> Lưu vào thư viện
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">OCR nhận dạng tốt chữ in rõ nét. Chữ viết tay, công thức toán (phân số, căn, mũ) và hình vẽ thường bị sai hoặc bỏ sót.</p>
                </>
              )}
            </div>

            <div className="card space-y-3">
              <div className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4" /> Đọc đề bằng AI (ảnh → bài toán)</div>
              {ai && !ai.ready && <Alert kind="warn">{ai.message}</Alert>}
              <div className="grid grid-cols-2 gap-2">
                <select className="input" value={opts.subject} onChange={(e) => setOpts({ ...opts, subject: e.target.value })} aria-label="Môn">{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
                <select className="input" value={opts.grade} onChange={(e) => setOpts({ ...opts, grade: Number(e.target.value) })} aria-label="Lớp">{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
                <select className="input col-span-2" value={opts.task} onChange={(e) => setOpts({ ...opts, task: e.target.value as 'transcribe' | 'solve' })} aria-label="Nhiệm vụ">
                  <option value="transcribe">Chỉ chép & chuẩn hóa đề (không giải)</option>
                  <option value="solve">Chép đề và giải từng bước</option>
                </select>
                <input className="input col-span-2" placeholder="Yêu cầu thêm (không bắt buộc)" value={opts.instructions} onChange={(e) => setOpts({ ...opts, instructions: e.target.value })} maxLength={1000} aria-label="Yêu cầu thêm" />
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={opts.useOcr} onChange={(e) => setOpts({ ...opts, useOcr: e.target.checked })} /> Gửi kèm kết quả OCR để đối chiếu số liệu</label>
              <p className="text-xs text-slate-500">Ảnh (thu nhỏ ≤ 2048px) được gửi tới máy chủ của trường và nhà cung cấp AI để xử lý; máy chủ không lưu ảnh. Không dùng ảnh có thông tin cá nhân của học sinh.</p>
              <button className="btn-accent" onClick={() => void askAi()} disabled={aiBusy || !ai?.ready}>{aiBusy ? <Spinner /> : <Sparkles className="h-4 w-4" />} Đọc đề bằng AI</button>
            </div>
          </div>

          {r && (
            <div className="card space-y-4 xl:col-span-2" data-testid="image-problem-result">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">Kết quả đọc đề</h2>
                <Badge tone={r.confidence === 'high' ? 'green' : r.confidence === 'medium' ? 'amber' : 'red'}>
                  Độ tin cậy AI: {r.confidence === 'high' ? 'cao' : r.confidence === 'medium' ? 'trung bình' : 'thấp'}
                </Badge>
                <span className="text-xs text-slate-500">{res!.meta.provider} · {res!.meta.model}</span>
                <button className="btn-primary ml-auto" onClick={() => setToBank(true)} disabled={!draft?.stem}><FileQuestion className="h-4 w-4" /> Đưa vào ngân hàng câu hỏi</button>
              </div>
              {errors.map((x, i) => <Alert key={`e${i}`} kind="error"><MathText text={x.message} /></Alert>)}
              {warnings.map((x, i) => <Alert key={`w${i}`} kind="warn"><MathText text={x.message} /></Alert>)}
              <div className="grid gap-4 lg:grid-cols-2">
                <section>
                  <h3 className="mb-1 font-semibold">Chép nguyên văn từ ảnh</h3>
                  <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-navy-800/50"><MathText text={r.transcription || '(trống)'} /></div>
                  {r.figure.present && (
                    <>
                      <h3 className="mt-3 mb-1 font-semibold">Hình vẽ</h3>
                      <p className="text-sm">{r.figure.description}</p>
                    </>
                  )}
                </section>
                <section>
                  <h3 className="mb-1 font-semibold">Dữ kiện quan sát được (có trong ảnh)</h3>
                  {r.givens.length ? (
                    <table className="table text-sm">
                      <thead><tr><th>Đại lượng</th><th>Giá trị</th><th>Nguồn</th></tr></thead>
                      <tbody>
                        {r.givens.map((g, i) => (
                          <tr key={i}><td><MathText text={g.name} /></td><td><MathText text={`${g.value} ${g.unit}`} /></td><td><Badge tone={g.source === 'text' ? 'navy' : 'gold'}>{g.source === 'text' ? 'Chữ đề' : 'Trên hình'}</Badge></td></tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <p className="text-sm text-slate-500">Không có.</p>}
                  <h3 className="mt-3 mb-1 font-semibold">Suy luận (không ghi trực tiếp trong ảnh)</h3>
                  {r.inferred.length ? (
                    <ul className="list-disc space-y-1 pl-5 text-sm">{r.inferred.map((x, i) => <li key={i}><MathText text={x.statement} />{x.basis && <span className="text-slate-500"> — căn cứ: <MathText text={x.basis} /></span>}</li>)}</ul>
                  ) : <p className="text-sm text-slate-500">Không có.</p>}
                  {r.unreadable.length > 0 && (
                    <>
                      <h3 className="mt-3 mb-1 font-semibold text-amber-700">Không đọc rõ</h3>
                      <ul className="list-disc pl-5 text-sm">{r.unreadable.map((x, i) => <li key={i}>{x}</li>)}</ul>
                    </>
                  )}
                </section>
              </div>
              <section>
                <h3 className="mb-1 font-semibold">Đề bài chuẩn hóa</h3>
                <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-700"><MathText text={r.problem || '(trống)'} /></div>
              </section>
              {r.solution && (
                <section>
                  <h3 className="mb-1 font-semibold">Lời giải (AI — giáo viên cần kiểm tra)</h3>
                  <ol className="list-decimal space-y-1 pl-5 text-sm">{r.solution.steps.map((s, i) => <li key={i}><MathText text={s} /></li>)}</ol>
                  <div className="mt-2 font-semibold">Đáp số: <MathText text={r.solution.answer} /></div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
      {pickLib && <LibraryPicker title="Chọn ảnh từ thư viện" kind="image" onClose={() => setPickLib(false)} onPick={(it) => { setPickLib(false); void run(async () => reset(await local(edu().scan.imageFromLibrary(it.id)))); }} />}
      {toBank && draft && (
        <Modal title="Đưa vào ngân hàng câu hỏi" onClose={() => setToBank(false)}>
          {errors.length > 0 && <div className="mb-3"><Alert kind="error">Kết quả AI có lỗi kiểm tra — hãy sửa đề/đáp án trước khi lưu.</Alert></div>}
          <QuestionEditor
            initial={draft}
            onCancel={() => setToBank(false)}
            onSave={(q) =>
              void run(async () => {
                await local(edu().questions.save([{ subject: opts.subject, grade: opts.grade, source: 'photo', question: q }]));
                setToBank(false);
                setMsg('Đã lưu câu hỏi vào ngân hàng (nguồn: ảnh).');
              })
            }
          />
        </Modal>
      )}
    </div>
  );
}
