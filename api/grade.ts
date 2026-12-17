import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI } from '@google/genai';

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

interface QuestionKeyPayload {
  number: number;
  type: 'pg' | 'bs' | 'isian';
  correctAnswer: string;
  weight: number;
}

interface GradeRequestBody {
  imageBase64?: string;
  mimeType?: string;
  examTitle?: string;
  questions?: QuestionKeyPayload[];
  studentNameInput?: string;
  studentIdInput?: string;
}

interface AiGradedAnswer {
  questionNumber: number;
  studentAnswer: string;
  isCorrect: boolean;
  confidence: 'tinggi' | 'sedang' | 'rendah';
  aiNote: string;
}

interface AiGradeResponse {
  detectedStudentName: string;
  detectedStudentId: string;
  overallNotes: string;
  answers: AiGradedAnswer[];
}

async function readJsonBody(req: VercelReq): Promise<GradeRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as GradeRequestBody;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as GradeRequestBody;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as GradeRequestBody;
}

function buildGradingSchema() {
  return {
    type: 'object',
    properties: {
      detectedStudentName: {
        type: 'string',
        description:
          'Nama siswa yang terbaca dari foto lembar jawaban (jika ada). Kosongkan string "" jika tidak tertulis atau tidak terbaca.',
      },
      detectedStudentId: {
        type: 'string',
        description:
          'NISN, nomor absen, atau kelas siswa yang terbaca dari foto lembar jawaban (jika ada). Kosongkan string "" jika tidak ada.',
      },
      overallNotes: {
        type: 'string',
        description:
          'Catatan singkat kondisi kertas jawaban secara keseluruhan dalam Bahasa Indonesia. Kosongkan jika normal.',
      },
      answers: {
        type: 'array',
        description: 'Daftar jawaban yang terdeteksi untuk setiap nomor soal sesuai kunci jawaban.',
        items: {
          type: 'object',
          properties: {
            questionNumber: {
              type: 'integer',
              description: 'Nomor urut soal.',
            },
            studentAnswer: {
              type: 'string',
              description:
                'Jawaban siswa yang terbaca dari foto. Untuk Pilihan Ganda tulis hurufnya (misal A, B, C, D, E). Untuk Benar/Salah tulis "Benar" atau "Salah". Untuk Isian Singkat tulis teks/angka persis yang ditulis siswa. Tulis "-" jika tidak dijawab atau kosong.',
            },
            isCorrect: {
              type: 'boolean',
              description:
                'True jika jawaban siswa cocok/benar sesuai kunci jawaban, false jika salah atau kosong.',
            },
            confidence: {
              type: 'string',
              enum: ['tinggi', 'sedang', 'rendah'],
              description: 'Tingkat keyakinan pembacaan tulisan/tanda siswa.',
            },
            aiNote: {
              type: 'string',
              description:
                'Catatan khusus dalam Bahasa Indonesia jika tulisan tangan ragu-ragu, ada coretan/tip-ex, tanda ganda, atau jawaban tidak terbaca jelas. Kosongkan "" jika terbaca jelas.',
            },
          },
          required: ['questionNumber', 'studentAnswer', 'isCorrect', 'confidence', 'aiNote'],
        },
      },
    },
    required: ['detectedStudentName', 'detectedStudentId', 'overallNotes', 'answers'],
  };
}

export default async function handler(req: VercelReq, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Metode tidak diizinkan. Gunakan POST.' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      sendJson(res, 500, {
        error:
          'Variabel environment GEMINI_API_KEY belum diatur di Vercel (Project Settings > Environment Variables).',
      });
      return;
    }

    const body = await readJsonBody(req);
    const { imageBase64, mimeType, examTitle, questions, studentNameInput, studentIdInput } = body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      sendJson(res, 400, { error: 'Gambar lembar jawaban wajib disertakan.' });
      return;
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      sendJson(res, 400, { error: 'Kunci jawaban paket ujian tidak boleh kosong.' });
      return;
    }

    const validMime =
      typeof mimeType === 'string' && mimeType.startsWith('image/')
        ? mimeType
        : 'image/jpeg';

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    if (!cleanBase64 || cleanBase64.length < 100) {
      sendJson(res, 400, { error: 'Data gambar tidak valid atau terlalu kecil.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const keySummary = questions
      .map((q) => `No. ${q.number} -> Kunci: ${String(q.correctAnswer).toUpperCase()}`)
      .join('\n');

    const systemInstruction = `Anda adalah asisten koreksi ujian Pilihan Ganda (A, B, C, D, E) profesional untuk guru di Indonesia.
Tugas Anda adalah membaca foto lembar jawaban Pilihan Ganda siswa secara bebas (kertas tulis tangan, buku tulis, kertas ulangan bebas, maupun lembar soal yang disilang/dilingkari/dicentang — BUKAN harus LJK kaku).

Aturan pembacaan dan penilaian Pilihan Ganda:
1. Deteksi setiap nomor soal dari nomor 1 hingga ${questions.length} pada foto, terlepas dari tata letak baris atau kolom (bisa 1 kolom, 2 kolom, tabel, atau memanjang).
2. Kenali semua bentuk penandaan jawaban Pilihan Ganda siswa: huruf tulisan tangan (a/A, b/B, c/C, d/D, e/E), tanda silang (X) pada opsi A-E, lingkaran (O), centang (✓), arsiran, atau garis bawah pada pilihan jawaban.
3. Normalisasi jawaban siswa ke huruf kapital tunggal ("A", "B", "C", "D", atau "E").
4. Jika siswa memberi coretan atau tip-ex pada satu huruf lalu menulis/memilih huruf lain sebagai perbaikan, ambil jawaban final yang dimaksud siswa dan beri catatan singkat di aiNote (misal: "Ada coretan pada B, diganti C").
5. Jika siswa memilih lebih dari satu huruf tanpa coretan yang jelas, tulis keduanya (misal "A/B"), set isCorrect = false, dan tulis catatan di aiNote ("Pilihan ganda lebih dari satu").
6. Bandingkan jawaban siswa dengan kunci jawaban secara tepat (A===A, dst).
7. Jika suatu nomor tidak ditemukan atau kosong di kertas, isi studentAnswer dengan "-" dan isCorrect = false, serta aiNote = "Tidak terjawab / tidak ditemukan di foto".
8. Pastikan array answers berisi tepat ${questions.length} item, satu untuk setiap nomor soal dari 1 sampai ${questions.length}.
9. Jika nama siswa atau NISN/Kelas terlihat di bagian atas/sudut kertas, ekstrak ke detectedStudentName dan detectedStudentId.
10. Semua catatan (aiNote dan overallNotes) WAJIB menggunakan Bahasa Indonesia yang singkat, jelas, dan membantu guru.`;

    const promptText = `Judul Paket Ujian Pilihan Ganda: ${examTitle || 'Ujian Pilihan Ganda'}
${studentNameInput ? `Info Nama dari Guru: ${studentNameInput}` : 'Guru belum mengisi nama siswa, silakan baca nama dari foto jika tertulis.'}
${studentIdInput ? `Info NISN/Kelas dari Guru: ${studentIdInput}` : ''}

Berikut adalah Kunci Jawaban Resmi Pilihan Ganda (${questions.length} soal):
${keySummary}

Silakan baca lembar jawaban Pilihan Ganda siswa pada foto terlampir, cocokkan tiap nomor dengan kunci jawaban di atas, dan kembalikan hasilnya dalam format JSON sesuai skema.`;

    const interactionResult = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: [
        {
          type: 'image',
          mime_type: validMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: buildGradingSchema(),
      },
      store: false,
    });

    const rawText = interactionResult.output_text?.trim();
    if (!rawText) {
      sendJson(res, 502, {
        error:
          'AI tidak mengembalikan hasil pembacaan. Coba ambil ulang foto dengan pencahayaan lebih terang.',
      });
      return;
    }

    let parsed: AiGradeResponse;
    try {
      parsed = JSON.parse(rawText) as AiGradeResponse;
    } catch {
      sendJson(res, 502, {
        error: 'Format respons AI tidak valid. Silakan pindai ulang lembar jawaban.',
      });
      return;
    }

    const answerMap = new Map<number, AiGradedAnswer>();
    if (Array.isArray(parsed.answers)) {
      for (const ans of parsed.answers) {
        if (typeof ans.questionNumber === 'number') {
          answerMap.set(ans.questionNumber, ans);
        }
      }
    }

    const normalizedAnswers: AiGradedAnswer[] = questions.map((q) => {
      const found = answerMap.get(q.number);
      if (!found) {
        return {
          questionNumber: q.number,
          studentAnswer: '-',
          isCorrect: false,
          confidence: 'rendah',
          aiNote: 'Nomor tidak terdeteksi di foto',
        };
      }
      return {
        questionNumber: q.number,
        studentAnswer: String(found.studentAnswer ?? '-').trim() || '-',
        isCorrect: Boolean(found.isCorrect),
        confidence:
          found.confidence === 'tinggi' ||
          found.confidence === 'sedang' ||
          found.confidence === 'rendah'
            ? found.confidence
            : 'sedang',
        aiNote: String(found.aiNote ?? '').trim(),
      };
    });

    sendJson(res, 200, {
      detectedStudentName: String(parsed.detectedStudentName ?? '').trim(),
      detectedStudentId: String(parsed.detectedStudentId ?? '').trim(),
      overallNotes: String(parsed.overallNotes ?? '').trim(),
      answers: normalizedAnswers,
    });
  } catch (error) {
    console.error('Error in Vercel /api/grade:', error);
    const message = error instanceof Error ? error.message : String(error);
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status?: number }).status)
        : 500;

    if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
      sendJson(res, status, {
        error: 'API Key Gemini tidak valid atau akses ditolak. Periksa Environment Variables di Vercel.',
      });
      return;
    }
    if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
      sendJson(res, 429, {
        error: 'Batas kuota pemindaian sementara tercapai. Tunggu beberapa saat lalu coba lagi.',
      });
      return;
    }
    sendJson(res, 500, {
      error: 'Terjadi gangguan saat memproses foto lembar jawaban. Silakan coba lagi.',
    });
  }
}
