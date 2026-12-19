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
  choiceCount?: number;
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

interface CompactAiAnswer {
  q: number;
  a: string;
  n?: string;
}

interface CompactAiResponse {
  name?: string;
  id?: string;
  notes?: string;
  answers: CompactAiAnswer[];
}

const MODEL_CANDIDATES: Array<{ model: string; thinkingLevel: 'minimal' }> = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { model: 'gemini-helium', thinkingLevel: 'minimal' },
];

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

function buildCompactOcrSchema(includeIdentity: boolean) {
  const properties: Record<string, unknown> = {
    answers: {
      type: 'array',
      description: 'Jawaban PG siswa per nomor soal.',
      items: {
        type: 'object',
        properties: {
          q: {
            type: 'integer',
            description: 'Nomor soal.',
          },
          a: {
            type: 'string',
            description:
              'Huruf pilihan siswa (A-E), "A/B" jika ganda tanpa coretan jelas, atau "-" jika kosong/tidak ada.',
          },
          n: {
            type: 'string',
            description:
              'Isi singkat Bahasa Indonesia hanya jika ada coretan/tip-ex, tanda ganda, atau ragu-ragu. Kosongkan jika jelas.',
          },
        },
        required: ['q', 'a'],
      },
    },
    notes: {
      type: 'string',
      description: 'Catatan singkat kondisi foto hanya jika buram/miring/terpotong. Kosongkan jika jelas.',
    },
  };

  if (includeIdentity) {
    properties.name = {
      type: 'string',
      description: 'Nama siswa dari foto jika tertulis, kosongkan "" jika tidak ada.',
    };
    properties.id = {
      type: 'string',
      description: 'NISN/Kelas/No. Absen dari foto jika tertulis, kosongkan "" jika tidak ada.',
    };
  }

  return {
    type: 'object',
    properties,
    required: includeIdentity ? ['name', 'id', 'answers'] : ['answers'],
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
    const { imageBase64, mimeType, examTitle, choiceCount, questions, studentNameInput, studentIdInput } = body;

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

    const validChoiceCount = choiceCount === 3 || choiceCount === 4 || choiceCount === 5 ? choiceCount : 5;
    const allowedLetters = ['A', 'B', 'C', 'D', 'E'].slice(0, validChoiceCount);
    const allowedLabel = allowedLetters.join('/');
    const totalQuestions = questions.length;
    const needIdentity = !studentNameInput?.trim() || !studentIdInput?.trim();

    const systemInstruction = `Pembaca OCR lembar jawaban Pilihan Ganda (${allowedLabel}) Indonesia.
Baca foto secara objektif (kertas tulis tangan bebas, buku tulis, atau lembar soal dengan silang X, lingkaran O, centang, arsiran, atau garis bawah).
- Opsi sah: ${allowedLabel}.
- Kembalikan tepat ${totalQuestions} item (nomor 1 sampai ${totalQuestions}) di array "answers".
- "a": huruf kapital tunggal (${allowedLabel}). Jika memilih lebih dari satu tanpa coretan jelas tulis misal "A/B" dan isi "n":"Pilihan ganda". Jika ada coretan lalu diganti, ambil jawaban final dan isi "n" singkat. Jika kosong/tidak ada di foto, isi "a":"-".
- Jangan isi "n" jika terbaca jelas.${needIdentity ? '\n- Ekstrak nama siswa ke "name" dan NISN/kelas/absen ke "id" bila tertulis di kertas.' : ''}`;

    const promptText = `Ekstrak jawaban Pilihan Ganda (${allowedLabel}) untuk nomor 1 sampai ${totalQuestions} dari foto berikut dalam format JSON ringkas.${examTitle ? ` Ujian: ${examTitle}.` : ''}`;

    let lastError: unknown = null;
    let interactionResult: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;

    for (const candidate of MODEL_CANDIDATES) {
      try {
        interactionResult = await ai.interactions.create({
          model: candidate.model,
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
            thinking_level: candidate.thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: buildCompactOcrSchema(needIdentity),
          },
          store: false,
        });
        break;
      } catch (err) {
        lastError = err;
        const errStatus =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: number }).status)
            : 500;
        if (errStatus >= 400 && errStatus < 500 && errStatus !== 429 && errStatus !== 404) {
          throw err;
        }
        console.warn(`Vercel fallback from ${candidate.model} (status ${errStatus})`);
      }
    }

    if (!interactionResult) {
      throw lastError || new Error('Gagal menghubungi layanan Gemini.');
    }

    const rawText = interactionResult.output_text?.trim();
    if (!rawText) {
      sendJson(res, 502, {
        error:
          'AI tidak mengembalikan hasil pembacaan. Coba ambil ulang foto dengan pencahayaan lebih terang.',
      });
      return;
    }

    let parsed: CompactAiResponse;
    try {
      parsed = JSON.parse(rawText) as CompactAiResponse;
    } catch {
      sendJson(res, 502, {
        error: 'Format respons AI tidak valid. Silakan pindai ulang lembar jawaban.',
      });
      return;
    }

    const answerMap = new Map<number, CompactAiAnswer>();
    if (Array.isArray(parsed.answers)) {
      for (const ans of parsed.answers) {
        const qNum = Number(ans.q);
        if (Number.isInteger(qNum) && qNum > 0) {
          answerMap.set(qNum, ans);
        }
      }
    }

    // Penilaian dilakukan deterministik di server (0ms & akurat 100%)
    const normalizedAnswers: AiGradedAnswer[] = questions.map((q) => {
      const found = answerMap.get(q.number);
      const key = String(q.correctAnswer || '').trim().toUpperCase();

      if (!found) {
        return {
          questionNumber: q.number,
          studentAnswer: '-',
          isCorrect: false,
          confidence: 'rendah',
          aiNote: 'Nomor tidak terdeteksi di foto',
        };
      }

      const studentAnswer = String(found.a ?? '-').trim().toUpperCase() || '-';
      const note = String(found.n ?? '').trim();
      const isBlank = studentAnswer === '-';
      const isMultiple = studentAnswer.includes('/');
      const isCorrect = !isBlank && !isMultiple && studentAnswer === key;

      const confidence: 'tinggi' | 'sedang' | 'rendah' =
        isBlank || isMultiple ? 'rendah' : note ? 'sedang' : 'tinggi';

      return {
        questionNumber: q.number,
        studentAnswer,
        isCorrect,
        confidence,
        aiNote: isBlank && !note ? 'Tidak terjawab / tidak ditemukan di foto' : note,
      };
    });

    sendJson(res, 200, {
      detectedStudentName: needIdentity ? String(parsed.name ?? '').trim() : '',
      detectedStudentId: needIdentity ? String(parsed.id ?? '').trim() : '',
      overallNotes: String(parsed.notes ?? '').trim(),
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
    if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('too_many_requests')) {
      sendJson(res, 429, {
        error:
          'Batas kuota harian API Gemini sedang penuh (Free Tier). Coba lagi beberapa saat lagi atau tingkatkan kuota API Key Anda di Vercel.',
      });
      return;
    }
    sendJson(res, 500, {
      error: 'Terjadi gangguan saat memproses foto lembar jawaban. Silakan coba lagi.',
    });
  }
}
