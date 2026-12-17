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
          'Catatan singkat kondisi kertas jawaban secara keseluruhan dalam Bahasa Indonesia (misal: foto jelas, ada beberapa coretan, pencahayaan agak redup). Kosongkan jika normal.',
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
                'True jika jawaban siswa cocok/benar sesuai kunci jawaban (untuk isian singkat pertimbangkan kesetaraan makna atau satuan yang wajar), false jika salah atau kosong.',
            },
            confidence: {
              type: 'string',
              enum: ['tinggi', 'sedang', 'rendah'],
              description:
                'Tingkat keyakinan pembacaan tulisan/tanda siswa: tinggi, sedang, atau rendah.',
            },
            aiNote: {
              type: 'string',
              description:
                'Catatan khusus dalam Bahasa Indonesia jika tulisan tangan ragu-ragu, ada coretan/tip-ex, tanda silang/lingkaran ganda, atau jawaban tidak terbaca jelas. Kosongkan string "" jika terbaca jelas dan yakin.',
            },
          },
          required: ['questionNumber', 'studentAnswer', 'isCorrect', 'confidence', 'aiNote'],
        },
      },
    },
    required: ['detectedStudentName', 'detectedStudentId', 'overallNotes', 'answers'],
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
      const { imageBase64, mimeType, examTitle, questions, studentNameInput, studentIdInput } = body;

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

      const keySummary = questions
        .map((q) => {
          const typeLabel =
            q.type === 'pg'
              ? 'Pilihan Ganda'
              : q.type === 'bs'
                ? 'Benar/Salah'
                : 'Isian Singkat';
          return `No. ${q.number} [${typeLabel}] -> Kunci: "${q.correctAnswer}"`;
        })
        .join('\n');

      const systemInstruction = `Anda adalah asisten koreksi ujian profesional untuk guru di Indonesia.
Tugas Anda adalah membaca foto lembar jawaban siswa secara bebas (kertas tulis tangan, buku tulis, kertas ulangan bebas, maupun lembar soal yang disilang/dilingkari/dicentang — BUKAN LJK kaku).

Aturan pembacaan dan penilaian:
1. Deteksi setiap nomor soal dari nomor 1 hingga ${questions.length} pada foto, terlepas dari tata letak baris atau kolom (bisa 1 kolom, 2 kolom, atau tersebar di kertas).
2. Kenali semua bentuk penandaan jawaban siswa: huruf tulisan tangan (a/A, b/B, dst), tanda silang (X), lingkaran (O), centang (✓), garis bawah, atau tulisan jawaban singkat/angka.
3. Untuk Pilihan Ganda: normalisasi jawaban siswa ke huruf kapital tunggal (A, B, C, D, atau E). Jika siswa memilih lebih dari satu tanpa coretan yang jelas, tulis keduanya (misal "A/B") dan beri isCorrect = false serta catatan di aiNote. Jika ada coretan lalu diganti jawaban lain, ambil jawaban final yang dimaksud siswa dan beri catatan di aiNote bahwa ada coretan.
4. Untuk Benar/Salah: normalisasi ke "Benar" atau "Salah" (jika siswa menulis B/S atau T/F atau Benar/Salah atau ceklis/silang pada kolom Benar/Salah, interpretasikan dengan tepat).
5. Untuk Isian Singkat: tulis jawaban siswa apa adanya. Set isCorrect = true jika maknanya/angkanya benar sesuai kunci (toleransi perbedaan huruf besar/kecil, spasi, atau penulisan satuan yang ekuivalen, misal "12 cm" vs "12" jika konteksnya angka, namun tetap beri catatan singkat jika ragu).
6. Jika suatu nomor tidak ditemukan atau kosong di kertas, isi studentAnswer dengan "-" dan isCorrect = false, serta aiNote = "Tidak terjawab / tidak ditemukan di foto".
7. Pastikan array answers berisi tepat ${questions.length} item, satu untuk setiap nomor soal dari 1 sampai ${questions.length}.
8. Jika nama siswa atau NISN/Kelas terlihat di bagian atas/sudut kertas, ekstrak ke detectedStudentName dan detectedStudentId.
9. Semua catatan (aiNote dan overallNotes) WAJIB menggunakan Bahasa Indonesia yang singkat, jelas, dan membantu guru.`;

      const promptText = `Judul Paket Ujian: ${examTitle || 'Ujian Sekolah'}
${studentNameInput ? `Info Nama dari Guru: ${studentNameInput}` : 'Guru belum mengisi nama siswa, silakan baca nama dari foto jika tertulis.'}
${studentIdInput ? `Info NISN/Kelas dari Guru: ${studentIdInput}` : ''}

Berikut adalah Kunci Jawaban Resmi (${questions.length} soal):
${keySummary}

Silakan baca lembar jawaban siswa pada foto terlampir, cocokkan tiap nomor dengan kunci jawaban di atas, dan kembalikan hasilnya dalam format JSON sesuai skema.`;

      let lastError: unknown = null;
      let interactionResult: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          interactionResult = await ai.interactions.create({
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
              thinking_level: 'medium',
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: buildGradingSchema(),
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
          if (errStatus >= 400 && errStatus < 500 && errStatus !== 429) {
            throw err;
          }
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 900));
          }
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

      let parsed: AiGradeResponse;
      try {
        parsed = JSON.parse(rawText) as AiGradeResponse;
      } catch {
        res.status(502).json({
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

      res.json({
        detectedStudentName: String(parsed.detectedStudentName ?? '').trim(),
        detectedStudentId: String(parsed.detectedStudentId ?? '').trim(),
        overallNotes: String(parsed.overallNotes ?? '').trim(),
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
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Batas kuota pemindaian sementara tercapai. Tunggu beberapa saat lalu coba lagi.',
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
