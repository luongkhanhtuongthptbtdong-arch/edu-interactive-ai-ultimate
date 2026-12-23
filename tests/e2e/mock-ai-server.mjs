/**
 * MÁY CHỦ AI GIẢ LẬP — CHỈ DÙNG KIỂM THỬ. Mô phỏng định dạng OpenAI Chat Completions / Models.
 * Không dùng trong sản xuất. Chạy: node tests/e2e/mock-ai-server.mjs [port]
 */
import http from 'node:http';

const port = Number(process.argv[2] ?? 8799);
const plan = {
  title: 'Phương trình bậc hai một ẩn',
  objectives: { knowledge: ['Nhận biết phương trình $ax^2+bx+c=0$ với $a \\neq 0$'], competencies: ['Giải quyết vấn đề toán học'], qualities: ['Trách nhiệm'] },
  materials: { teacher: ['Máy chiếu', 'Phiếu học tập'], students: ['SGK', 'Bảng nhóm'] },
  activities: {
    warmUp: { name: 'Trò chơi đoán số', objective: 'Tạo hứng thú', content: 'Tìm số $x$ biết $x^2 = 9$', product: 'Câu trả lời của HS', durationMinutes: 5, organization: [{ step: 'Chuyển giao nhiệm vụ', teacher: 'Nêu câu đố', students: 'Suy nghĩ' }] },
    knowledge: [{ name: 'Công thức nghiệm', objective: 'Nắm công thức $\\Delta = b^2 - 4ac$', content: 'Xây dựng công thức nghiệm', product: 'Công thức $x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$', durationMinutes: 20, organization: [{ step: 'Thực hiện nhiệm vụ', teacher: 'Hướng dẫn', students: 'Làm việc nhóm' }] }],
    practice: { name: 'Luyện tập', objective: 'Vận dụng công thức', content: 'Giải $x^2-5x+6=0$', product: '$x=2; x=3$', durationMinutes: 10, organization: [{ step: 'Báo cáo, thảo luận', teacher: 'Gọi HS', students: 'Trình bày' }] },
    application: { name: 'Vận dụng thực tế', objective: 'Liên hệ thực tế', content: 'Bài toán diện tích mảnh vườn', product: 'Bài giải', durationMinutes: 10, organization: [{ step: 'Kết luận, nhận định', teacher: 'Chốt kiến thức', students: 'Ghi bài' }] },
  },
  worksheet: [{ question: 'Tính $\\Delta$ của $x^2-4x+3=0$', answer: '$\\Delta = 4$' }],
  differentiatedExercises: [{ level: 'co_ban', task: 'Giải $x^2-1=0$', answer: '$x=\\pm 1$' }],
  assessment: [{ criterion: 'Giải đúng phương trình', method: 'Quan sát', tool: 'Phiếu học tập' }],
  interactiveQuestions: [{ moment: 'Khởi động', question: 'Số nào bình phương bằng 9?', expected: '3 và -3' }],
  assumptions: ['Lớp có máy chiếu'],
};
const questions = {
  questions: [
    { type: 'mcq', level: 'nhan_biet', stem: 'Phương trình nào là phương trình bậc hai một ẩn?', options: ['$2x+1=0$', '$x^2-3x+2=0$', '$\\frac{1}{x}=2$', '$x^3=1$'], answerIndex: 1, explanation: 'Có dạng $ax^2+bx+c=0$, $a=1 \\neq 0$.' },
    { type: 'mcq', level: 'thong_hieu', stem: 'Biệt thức của $x^2-4x+3=0$ là', options: ['$\\Delta=4$', '$\\Delta=16$', '$\\Delta=-4$', '$\\Delta=28$'], answerIndex: 1, explanation: 'Cố ý sai để kiểm thử.' },
    { type: 'true_false', level: 'van_dung', stem: 'Cho phương trình $x^2-5x+6=0$.', statements: [{ text: 'Có hai nghiệm phân biệt', correct: true }, { text: 'Tổng hai nghiệm bằng 5', correct: true }, { text: 'Tích hai nghiệm bằng $-6$', correct: false }, { text: 'Nghiệm lớn là 3', correct: true }], explanation: '$x_1=2, x_2=3$.' },
  ],
};
// Đọc ảnh: cố ý thêm số "37" không có trong ảnh để kiểm thử bước phát hiện số liệu bịa.
const imageProblem = (solve) => ({
  transcription: 'Bài 1. Cho tam giác ABC vuông tại A, biết AB = 6 cm và AC = 8 cm. Tính độ dài cạnh BC.',
  figure: { present: false, description: '' },
  givens: [{ name: 'AB', value: '6', unit: 'cm', source: 'text' }, { name: 'AC', value: '8', unit: 'cm', source: 'text' }],
  inferred: [{ statement: '$BC$ là cạnh huyền', basis: 'tam giác vuông tại $A$' }],
  unreadable: [],
  problem: 'Cho tam giác $ABC$ vuông tại $A$ có $AB = 6$ cm, $AC = 8$ cm và $\\widehat{B} = 37^\\circ$. Tính $BC$.',
  solution: solve ? { steps: ['Theo định lí Pythagore: $BC^2 = AB^2 + AC^2 = 36 + 64 = 100$', '$BC = 10$ cm'], answer: '$BC = 10$ cm' } : null,
  confidence: 'high',
});
// Bài trình chiếu: câu trắc nghiệm thứ hai cố ý sai đáp án (Δ = 4 nhưng answerIndex trỏ "Δ = 16") để kiểm thử bước kiểm chứng.
const deck = {
  title: 'Phương trình bậc hai một ẩn',
  slides: [
    { kind: 'title', title: 'Phương trình bậc hai một ẩn', subtitle: 'Toán 9', notes: 'Chào lớp, giới thiệu bài.' },
    { kind: 'activity', title: 'Khởi động', item: { type: 'word_cloud', stem: 'Một từ em nghĩ tới khi nghe "phương trình"?', maxWords: 1 } },
    { kind: 'content', title: 'Định nghĩa', bullets: ['Dạng $ax^2 + bx + c = 0$ với $a \\neq 0$', '$x$ là ẩn; $a, b, c$ là hệ số'], notes: 'Nhấn mạnh điều kiện a khác 0.' },
    { kind: 'activity', title: 'Kiểm tra nhanh', item: questions.questions[0] },
    { kind: 'two_column', title: 'Công thức nghiệm', left: ['$\\Delta = b^2 - 4ac$'], right: ['$\\Delta > 0$: hai nghiệm phân biệt', '$\\Delta < 0$: vô nghiệm'], notes: '' },
    { kind: 'activity', title: 'Tính biệt thức', item: questions.questions[1] },
    { kind: 'activity', title: 'Đúng hay sai?', item: questions.questions[2] },
    { kind: 'activity', title: 'Tự đánh giá', item: { type: 'poll', stem: 'Em hiểu bài đến đâu?', options: ['Rất rõ', 'Cần xem lại'] } },
  ],
};
const verify = { results: [{ index: 0, answer: 1, confident: true, note: '' }, { index: 1, answer: 0, confident: true, note: '$\\Delta = 16-12 = 4$' }, { index: 2, answer: [true, true, false, true], confident: true, note: '' }] };

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!/^Bearer sk-/.test(req.headers.authorization ?? '')) return send(401, { error: { message: 'Incorrect API key provided' } });
    if (req.method === 'GET' && req.url.startsWith('/v1/models')) return send(200, { data: [{ id: 'gpt-4.1-mini' }, { id: 'gpt-5-mini' }] });
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      const j = JSON.parse(body || '{}');
      const sys = j.messages?.[0]?.content ?? '';
      if (sys.includes('đọc ảnh chụp')) {
        const parts = j.messages?.[1]?.content;
        const hasImage = Array.isArray(parts) && parts.some((p) => p.type === 'image_url' && /^data:image\/(jpeg|png);base64,/.test(p.image_url?.url ?? ''));
        if (!hasImage) return send(400, { error: { message: 'mock: thiếu ảnh' } });
        const solve = String(parts[0]?.text ?? '').includes('GIẢI từng bước');
        return send(200, { model: j.model, choices: [{ message: { content: JSON.stringify(imageProblem(solve)) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1500, completion_tokens: 600 } });
      }
      const content = sys.includes('TỰ GIẢI') ? verify : sys.includes('BÀI TRÌNH CHIẾU') ? deck : sys.includes('kế hoạch bài dạy') ? plan : questions;
      return setTimeout(() => send(200, { model: j.model, choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1200, completion_tokens: 2400 } }), 300);
    }
    send(404, { error: { message: 'not found' } });
  });
}).listen(port, '127.0.0.1', () => console.log(`mock AI on :${port}`));
