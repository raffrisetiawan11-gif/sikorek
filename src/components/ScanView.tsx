import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  ImagePlus,
  RotateCcw,
  CheckCircle2,
  Loader2,
  AlertCircle,
  BookOpen,
  X,
  SwitchCamera,
} from 'lucide-react';
import type { ApiGradeResponse, ExamPackage, GradedAnswerItem, ScanResult } from '../types';
import { prepareImageForUpload, readFileAsDataUrl } from '../utils/image';
import { calculateScoreSummary, getEffectiveWeight } from '../utils/grading';

interface ScanViewProps {
  exams: ExamPackage[];
  selectedExamId: string;
  onSelectExamId: (examId: string) => void;
  onGoToMasterData: () => void;
  onScanComplete: (result: ScanResult) => void;
}

export const ScanView: React.FC<ScanViewProps> = ({
  exams,
  selectedExamId,
  onSelectExamId,
  onGoToMasterData,
  onScanComplete,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) || exams[0] || null;

  const [studentNameInput, setStudentNameInput] = useState('');
  const [studentIdInput, setStudentIdInput] = useState('');

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState('');

  const [capturedImage, setCapturedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    thumbnailDataUrl: string;
  } | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [gradeError, setGradeError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  const startLiveCamera = async (mode: 'environment' | 'user' = facingMode) => {
    setCameraError('');
    setGradeError('');
    stopCameraStream();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera langsung tidak tersedia di browser ini. Gunakan tombol "Ambil Foto HP" atau "Pilih dari Galeri".'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraOpen(false);
      setCameraError(
        'Izin kamera tidak aktif atau kamera tidak ditemukan. Silakan gunakan tombol "Ambil Foto HP" atau "Pilih dari Galeri".'
      );
    }
  };

  const handleToggleFacingMode = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraOpen) {
      startLiveCamera(next);
    }
  };

  const handleCaptureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const rawDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCameraStream();
    setCameraOpen(false);

    try {
      const prepared = await prepareImageForUpload(rawDataUrl);
      setCapturedImage(prepared);
      setGradeError('');
    } catch (err) {
      setGradeError(
        err instanceof Error ? err.message : 'Gagal memproses foto dari kamera.'
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopCameraStream();
    setCameraOpen(false);
    setCameraError('');
    setGradeError('');

    try {
      const rawDataUrl = await readFileAsDataUrl(file);
      const prepared = await prepareImageForUpload(rawDataUrl);
      setCapturedImage(prepared);
    } catch (err) {
      setGradeError(
        err instanceof Error ? err.message : 'Gagal membaca file gambar yang dipilih.'
      );
    }
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setGradeError('');
  };

  const handleSubmitGrade = async () => {
    if (!activeExam || !capturedImage || isProcessing) return;

    setIsProcessing(true);
    setGradeError('');

    try {
      const response = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: capturedImage.dataUrl,
          mimeType: capturedImage.mimeType,
          examTitle: activeExam.title,
          questions: activeExam.questions,
          studentNameInput: studentNameInput.trim(),
          studentIdInput: studentIdInput.trim(),
        }),
      });

      const rawBody = await response.text();
      let payload: Partial<ApiGradeResponse> & { error?: string } = {};
      try {
        payload = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        payload = {};
      }

      if (!response.ok) {
        if (response.status === 413) {
          throw new Error('Ukuran foto terlalu besar untuk server. Coba ambil ulang dengan jarak sedikit lebih jauh.');
        }
        if (response.status === 504) {
          throw new Error('Waktu pemrosesan server habis. Silakan coba pindai ulang.');
        }
        if (response.status === 404) {
          throw new Error('Endpoint /api/grade tidak ditemukan di server.');
        }
        throw new Error(payload?.error || `Gagal menilai lembar jawaban (HTTP ${response.status}).`);
      }

      const aiData = payload as ApiGradeResponse;

      const answers: GradedAnswerItem[] = activeExam.questions.map((q) => {
        const aiAns = aiData.answers.find((a) => a.questionNumber === q.number);
        const weight = getEffectiveWeight(
          q,
          activeExam.questions.length,
          activeExam.weightMode
        );
        return {
          questionNumber: q.number,
          type: q.type,
          studentAnswer: aiAns?.studentAnswer || '-',
          correctAnswer: q.correctAnswer,
          weight,
          isCorrect: aiAns ? aiAns.isCorrect : false,
          confidence: aiAns?.confidence || 'rendah',
          aiNote: aiAns?.aiNote || '',
        };
      });

      const summary = calculateScoreSummary(answers, activeExam.weightMode);

      const finalStudentName =
        studentNameInput.trim() ||
        aiData.detectedStudentName ||
        'Siswa (Tanpa Nama)';
      const finalStudentId =
        studentIdInput.trim() || aiData.detectedStudentId || '';

      const result: ScanResult = {
        id: `scan-${Date.now()}`,
        examId: activeExam.id,
        examTitle: activeExam.title,
        studentName: finalStudentName,
        studentId: finalStudentId,
        scannedAt: new Date().toISOString(),
        score: summary.score,
        earnedPoints: summary.earnedPoints,
        totalPoints: summary.totalPoints,
        correctCount: summary.correctCount,
        totalQuestions: summary.totalQuestions,
        overallNotes: aiData.overallNotes || '',
        answers,
        thumbnailDataUrl: capturedImage.thumbnailDataUrl,
      };

      // Reset nama siswa agar siap memindai siswa berikutnya dengan cepat
      setStudentNameInput('');
      setStudentIdInput('');
      setCapturedImage(null);
      onScanComplete(result);
    } catch (err) {
      setGradeError(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menghubungi server AI.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  if (exams.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
        <BookOpen className="w-10 h-10 text-slate-400 mx-auto" />
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900">
            Belum Ada Paket Ujian
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Buat paket ujian dan kunci jawaban terlebih dahulu di menu Master Data sebelum memindai lembar jawaban siswa.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToMasterData}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 cursor-pointer"
        >
          Buka Master Kunci Jawaban
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Pindai Lembar Pilihan Ganda
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Foto jawaban pilihan ganda (huruf A–E tulisan tangan, silang, lingkar, atau centang) untuk dinilai otomatis.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Panel Kiri (Pengaturan Paket & Identitas Siswa) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="scan-exam-select"
                  className="text-sm font-semibold text-slate-900"
                >
                  Pilih Paket Ujian
                </label>
                <button
                  type="button"
                  onClick={onGoToMasterData}
                  className="text-xs font-semibold text-blue-700 hover:underline min-h-[32px] px-1 cursor-pointer"
                >
                  Atur Kunci
                </button>
              </div>

              <select
                id="scan-exam-select"
                value={activeExam?.id || ''}
                onChange={(e) => onSelectExamId(e.target.value)}
                disabled={isProcessing}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {exams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.title} ({exam.questions.length} Soal)
                  </option>
                ))}
              </select>

              {activeExam && (
                <p className="text-xs text-slate-500 mt-2 tabular-nums">
                  {activeExam.questions.length} Soal
                  <span aria-hidden="true"> · </span>
                  {activeExam.weightMode === 'auto'
                    ? 'Bagi Rata Skala 100'
                    : 'Bobot Custom'}
                  {activeExam.subject && (
                    <>
                      <span aria-hidden="true"> · </span>
                      {activeExam.subject}
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div>
                <label
                  htmlFor="student-name"
                  className="block text-sm font-semibold text-slate-900 mb-1"
                >
                  Nama Siswa (Opsional)
                </label>
                <input
                  id="student-name"
                  type="text"
                  value={studentNameInput}
                  onChange={(e) => setStudentNameInput(e.target.value)}
                  disabled={isProcessing}
                  placeholder="Kosongkan agar AI baca dari kertas"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="student-id"
                  className="block text-sm font-semibold text-slate-900 mb-1"
                >
                  NISN / Kelas / No. Absen (Opsional)
                </label>
                <input
                  id="student-id"
                  type="text"
                  value={studentIdInput}
                  onChange={(e) => setStudentIdInput(e.target.value)}
                  disabled={isProcessing}
                  placeholder="Contoh: 7A / Absen 12"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Panduan Singkat Foto Jelas */}
          <div className="hidden lg:block bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Tips Hasil Baca Maksimal
            </h2>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
              <li>Pastikan seluruh nomor jawaban terlihat utuh dalam bingkai.</li>
              <li>Gunakan pencahayaan cukup terang dan hindari bayangan tangan.</li>
              <li>Kertas boleh berupa buku tulis, kertas ulangan bebas, atau lembar soal.</li>
            </ul>
          </div>
        </div>

        {/* Panel Kanan (Kamera / Preview Foto / Aksi Utama) */}
        <div className="lg:col-span-7">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {/* Hidden file inputs */}
            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* State 1: Kamera Live Sedang Terbuka */}
            {cameraOpen && !capturedImage && (
              <div className="relative bg-slate-950">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-[65vh] min-h-[320px] object-cover block"
                />

                {/* Bingkai Panduan Pemindaian */}
                <div className="pointer-events-none absolute inset-4 sm:inset-8 border border-white/40 rounded-xl">
                  <div className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-white rounded-tl-lg" />
                  <div className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-white rounded-tr-lg" />
                  <div className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-white rounded-bl-lg" />
                  <div className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-white rounded-br-lg" />
                </div>

                {/* Tombol Tutup & Ganti Kamera di Atas */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      stopCameraStream();
                      setCameraOpen(false);
                    }}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-black/60 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFacingMode}
                    aria-label="Ganti kamera depan atau belakang"
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-black/60 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
                  >
                    <SwitchCamera className="w-4 h-4" />
                    Putar
                  </button>
                </div>

                {/* Tombol Jepret di Thumb Zone Bawah */}
                <div className="p-4 bg-slate-950 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleCaptureFromVideo}
                    className="w-full sm:w-auto min-h-[52px] px-8 rounded-xl bg-blue-600 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-blue-700 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Camera className="w-5 h-5" />
                    Ambil Foto Jawaban
                  </button>
                </div>
              </div>
            )}

            {/* State 2: Foto Sudah Diambil -> Preview & Nilai Sekarang */}
            {capturedImage && (
              <div className="p-4 sm:p-6 space-y-4">
                <div className="relative rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  <img
                    src={capturedImage.dataUrl}
                    alt="Pratinjau lembar jawaban siswa"
                    className="w-full max-h-[55vh] object-contain mx-auto block"
                  />

                  {isProcessing && (
                    <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center text-white">
                      <Loader2 className="w-10 h-10 animate-spin mb-3 text-blue-400" />
                      <p className="text-base font-bold">
                        Sedang Membaca & Menilai...
                      </p>
                      <p className="text-xs text-slate-300 mt-1 max-w-xs">
                        AI sedang mendeteksi nomor soal, tulisan siswa, dan mencocokkan dengan kunci jawaban.
                      </p>
                    </div>
                  )}
                </div>

                {gradeError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                    <span>{gradeError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleRetake}
                    disabled={isProcessing}
                    className="min-h-[52px] px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Foto Ulang
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmitGrade}
                    disabled={isProcessing}
                    className="min-h-[52px] px-6 rounded-xl bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-blue-800 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Memproses...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-5 h-5" />
                        Nilai Sekarang
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* State 3: Awal (Siap Memindai) */}
            {!cameraOpen && !capturedImage && (
              <div className="p-5 sm:p-8 space-y-5">
                <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-3 bg-slate-50/70">
                  <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-slate-900">
                      Ambil Foto Lembar Jawaban PG
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-sm mx-auto">
                      Mendukung kertas tulis tangan bebas maupun lembar soal pilihan ganda (huruf A–E, silang, lingkaran, atau centang).
                    </p>
                  </div>
                </div>

                {cameraError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span>{cameraError}</span>
                  </div>
                )}

                {gradeError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                    <span>{gradeError}</span>
                  </div>
                )}

                {/* Tombol Aksi Utama di Thumb Zone */}
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => startLiveCamera('environment')}
                    className="w-full min-h-[52px] px-6 rounded-xl bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2.5 hover:bg-blue-800 active:scale-[0.99] transition-all cursor-pointer"
                  >
                    <Camera className="w-5 h-5" />
                    Buka Kamera Langsung
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-slate-600" />
                      Kamera Bawaan HP
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-slate-600" />
                      Upload dari Galeri
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
