import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

interface AiGradeResponse {
  detectedStudentName: string;
  detectedStudentId: string;
  overallNotes: string;
  answers: AiGradedAnswer[];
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

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/grade', async (req, res) => {
    try {
      const body = (req.body || {}) as GradeRequestBody;
      const { imageBase64, mimeType, examTitle, choiceCount, questions, studentNameInput, studentIdInput } = body;

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Gambar lembar jawaban wajib disertakan.' });
        return;
      }

      if (!Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({ error: 'Kunci jawaban paket ujian tidak boleh kosong.' });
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
        res.status(400).json({ error: 'Data gambar tidak valid atau terlalu kecil.' });
        return;
      }

      const ai = getGeminiClient();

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
          // Lanjut ke model cadangan saat kena rate limit (429), model tidak ada (404), atau gangguan server (5xx)
          if (errStatus >= 400 && errStatus < 500 && errStatus !== 429 && errStatus !== 404) {
            throw err;
          }
          console.warn(`Fallback from ${candidate.model} (status ${errStatus})`);
        }
      }

      if (!interactionResult) {
        throw lastError || new Error('Gagal menghubungi layanan Gemini.');
      }

      const rawText = interactionResult.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'AI tidak mengembalikan hasil pembacaan. Coba ambil ulang foto dengan pencahayaan lebih terang.',
        });
        return;
      }

      let parsed: CompactAiResponse;
      try {
        parsed = JSON.parse(rawText) as CompactAiResponse;
      } catch {
        res.status(502).json({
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

      res.json({
        detectedStudentName: needIdentity ? String(parsed.name ?? '').trim() : '',
        detectedStudentId: needIdentity ? String(parsed.id ?? '').trim() : '',
        overallNotes: String(parsed.notes ?? '').trim(),
        answers: normalizedAnswers,
      });
    } catch (error) {
      console.error('Error in /api/grade:', error);
      const message = error instanceof Error ? error.message : String(error);
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status?: number }).status)
          : 500;

      if (message === 'MISSING_API_KEY') {
        res.status(500).json({
          error: 'Kunci API Gemini belum dikonfigurasi di server (Settings > Secrets).',
        });
        return;
      }
      if (status === 403 || status === 400 || message.includes('API_KEY_INVALID')) {
        res.status(status).json({
          error: 'API Key Gemini tidak valid atau akses ditolak. Periksa Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('too_many_requests')) {
        res.status(429).json({
          error:
            'Batas kuota harian API Gemini sedang penuh (Free Tier). Coba lagi beberapa saat lagi atau tingkatkan kuota API Key Anda di Settings > Secrets.',
        });
        return;
      }
      res.status(500).json({
        error: 'Terjadi gangguan saat memproses foto lembar jawaban. Silakan coba lagi.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScanNilai AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
