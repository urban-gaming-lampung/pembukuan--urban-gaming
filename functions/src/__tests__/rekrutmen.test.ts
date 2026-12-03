import {
  DEFAULT_BANK_SOAL,
  buildCandidateSummary,
  buildExamQuestions,
  evaluateExamSession,
  evaluateProfileFlags,
  generateParametricKetelitian,
  gradeAnswer,
  hitungJarakMeter,
  hitungUmurTahun,
  sanitizeQuestionForClient,
  stripUndefinedDeep,
  TOKO_COORD,
} from '../rekrutmenEngine';

/** Meniru validasi ketat @google-cloud/firestore validateUserInput: gagal jika ada `undefined` / `NaN` di level mana pun. */
function assertFirestoreSafe(val: unknown, path = 'root'): void {
  if (val === undefined) {
    throw new Error(`Firestore invalid value: undefined found at ${path}`);
  }
  if (typeof val === 'number' && !Number.isFinite(val)) {
    throw new Error(`Firestore invalid number (${val}) at ${path}`);
  }
  if (val === null || typeof val !== 'object') return;
  if (Array.isArray(val)) {
    val.forEach((item, idx) => assertFirestoreSafe(item, `${path}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    assertFirestoreSafe(v, `${path}.${k}`);
  }
}

describe('rekrutmenEngine', () => {
  test('generateParametricKetelitian menghasilkan soal unik dengan tepat 1 jawaban benar per soal', () => {
    const qA = generateParametricKetelitian(101, 8);
    const qB = generateParametricKetelitian(909, 8);

    expect(qA).toHaveLength(8);
    expect(qB).toHaveLength(8);
    for (const q of qA) {
      expect(q.opsi?.length).toBe(4);
      const benar = (q.opsi || []).filter((o) => o.score === 1);
      expect(benar).toHaveLength(1);
    }
    const teksA = qA.map((x) => x.pertanyaan).sort().join('|');
    const teksB = qB.map((x) => x.pertanyaan).sort().join('|');
    expect(teksA).not.toEqual(teksB);
  });

  test('buildExamQuestions menyusun 5 modul penuh sesuai posisi jaga_antar, jaga_live, jaga_servis', () => {
    const antar = buildExamQuestions('jaga_antar', 'REMOTE', DEFAULT_BANK_SOAL, 42);
    const live = buildExamQuestions('jaga_live', 'REMOTE', DEFAULT_BANK_SOAL, 42);
    const servis = buildExamQuestions('jaga_servis', 'REMOTE', DEFAULT_BANK_SOAL, 42);

    expect(antar.some((q) => q.id === 'ps_antar_1')).toBe(true);
    expect(antar.some((q) => q.id === 'ps_live_1')).toBe(false);
    expect(live.some((q) => q.id === 'ps_live_1')).toBe(true);
    expect(servis.some((q) => q.id === 'ps_servis_1')).toBe(true);
    expect(servis.filter((q) => q.modul === 'TEKNIS_PS').length).toBeGreaterThan(
      antar.filter((q) => q.modul === 'TEKNIS_PS').length
    );

    const onsite = buildExamQuestions('jaga_antar', 'ONSITE', DEFAULT_BANK_SOAL, 77);
    expect(onsite).toHaveLength(10);
    expect(onsite.every((q) => q.modul !== 'ESAI')).toBe(true);
  });

  test('kandidat jujur, teliti, paham PS, tanpa pelanggaran -> RECOMMEND', () => {
    const questions = buildExamQuestions('jaga_antar', 'REMOTE', DEFAULT_BANK_SOAL, 123);
    const now = Date.now();
    const answers = questions.map((q, idx) => {
      if (q.tipe === 'ESAI') {
        return gradeAnswer(q, {
          essayText: 'Saya tolak dengan sopan karena semua transaksi wajib dicatat di aplikasi.',
          servedAt: now + idx * 10000,
          answeredAt: now + idx * 10000 + 25000,
          timedOut: false,
        });
      }
      // Pada Lie Scale, manusia jujur memilih Tidak setuju (l1) atau Sangat tidak setuju (l0)
      if (q.tag === 'LIE_SCALE') {
        const honest = (q.opsi || []).find((o) => o.id === 'l1') || q.opsi![0];
        return gradeAnswer(q, {
          selectedOptionId: honest.id,
          servedAt: now + idx * 10000,
          answeredAt: now + idx * 10000 + 5000,
          timedOut: false,
        });
      }
      const best = [...(q.opsi || [])].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      return gradeAnswer(q, {
        selectedOptionId: best.id,
        servedAt: now + idx * 10000,
        answeredAt: now + idx * 10000 + 6000,
        timedOut: false,
      });
    });

    const scores = evaluateExamSession({
      posisi: 'jaga_antar',
      mode: 'REMOTE',
      status: 'COMPLETED',
      questions,
      answers,
      violations: [],
      profil: {
        domisili: 'bandar_lampung',
        kecamatan: 'Kemiling',
        punyaKtp: 'ya',
        merokok: 'tidak',
        kerja10Jam: 'siap',
        siapWeekendMalam: 'siap_penuh',
        punyaMotor: 'milik_sendiri',
        punyaSimC: 'aktif',
        pahamJalan: 'hafal',
        siapBawaTv: 'siap',
      },
      startedAt: now,
      finishedAt: now + 900000,
    });

    expect(scores.integritas).toBe(100);
    expect(scores.ketelitian).toBe(100);
    expect(scores.teknisPs).toBe(100);
    expect(scores.lieScaleFlag).toBe(false);
    expect(scores.consistencyScore).toBe(100);
    expect(scores.trustScore).toBe(100);
    expect(scores.recommendation).toBe('RECOMMEND');

    const summary = buildCandidateSummary({
      nama: 'Budi',
      posisi: 'jaga_antar',
      mode: 'REMOTE',
      status: 'COMPLETED',
      scores,
      tampilkanSkor: true,
    });
    expect(summary.skorRingkas?.penalaranKonsolGame).toBe(100);
    // Pastikan summary pelamar tidak membocorkan properti internal
    expect((summary as any).lieScaleFlag).toBeUndefined();
    expect((summary as any).fatalFlags).toBeUndefined();
  });

  test('Hard Gate otomatis REJECT jika memilih 1 jawaban Fatal Red-Flag meski teknis PS 100', () => {
    const questions = buildExamQuestions('jaga_live', 'REMOTE', DEFAULT_BANK_SOAL, 321);
    const now = Date.now();
    const answers = questions.map((q, idx) => {
      if (q.tipe === 'ESAI') {
        return gradeAnswer(q, { essayText: 'Oke siap', servedAt: now, answeredAt: now + 10000, timedOut: false });
      }
      if (q.id === 'int_core_1') {
        const fatalOpt = (q.opsi || []).find((o) => o.fatal);
        return gradeAnswer(q, { selectedOptionId: fatalOpt!.id, servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
      }
      const best = [...(q.opsi || [])].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      return gradeAnswer(q, { selectedOptionId: best.id, servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
    });

    const scores = evaluateExamSession({
      posisi: 'jaga_live',
      mode: 'REMOTE',
      status: 'COMPLETED',
      questions,
      answers,
      violations: [],
      startedAt: now,
      finishedAt: now + 600000,
    });

    expect(scores.fatalFlags.length).toBeGreaterThanOrEqual(1);
    expect(scores.recommendation).toBe('REJECT');
  });

  test('Deteksi Lie Scale (Faking Good) + inkonsistensi pasangan cermin', () => {
    const questions = buildExamQuestions('jaga_servis', 'REMOTE', DEFAULT_BANK_SOAL, 555);
    const now = Date.now();
    const answers = questions.map((q, idx) => {
      if (q.tipe === 'ESAI') {
        return gradeAnswer(q, { essayText: 'Siap kerja', servedAt: now, answeredAt: now + 8000, timedOut: false });
      }
      if (q.tag === 'LIE_SCALE') {
        // Klaim sempurna "Sangat setuju" pada semua soal Lie Scale
        return gradeAnswer(q, { selectedOptionId: 'l3', servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
      }
      if (q.tag === 'PAIR_A') {
        // Jawab l1 (tidak setuju, skor 2) di A, tapi l1 (tidak setuju, skor 1) di B -> tidak sinkron bila ekstrem
        return gradeAnswer(q, { selectedOptionId: 'l0', servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
      }
      if (q.tag === 'PAIR_B') {
        return gradeAnswer(q, { selectedOptionId: 'l1', servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
      }
      const best = [...(q.opsi || [])].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      return gradeAnswer(q, { selectedOptionId: best.id, servedAt: now + idx * 5000, answeredAt: now + idx * 5000 + 5000, timedOut: false });
    });

    const scores = evaluateExamSession({
      posisi: 'jaga_servis',
      mode: 'REMOTE',
      status: 'COMPLETED',
      questions,
      answers,
      violations: [],
      startedAt: now,
      finishedAt: now + 600000,
    });

    expect(scores.lieScaleFlag).toBe(true);
    expect(scores.consistencyScore).toBe(0);
    expect(scores.recommendation).toBe('REJECT');
  });

  test('evaluateProfileFlags menandai domisili luar Bandar Lampung dan syarat motor/SIM', () => {
    const flags = evaluateProfileFlags('jaga_antar', {
      domisili: 'luar_kota',
      punyaKtp: 'tidak',
      merokok: 'ya_berat',
      kerja10Jam: 'keberatan',
      punyaMotor: 'tidak_ada',
      punyaSimC: 'tidak',
    });
    expect(flags.filter((f) => f.tone === 'bad').length).toBeGreaterThanOrEqual(5);
  });

  test('hitungJarakMeter akurat untuk titik toko URBAN Gaming Lampung', () => {
    const dist = hitungJarakMeter(TOKO_COORD.lat, TOKO_COORD.lng, TOKO_COORD.lat, TOKO_COORD.lng);
    expect(dist).toBe(0);
  });

  test('SEMUA payload Firestore (semua posisi, mode REMOTE & ONSITE, soal, jawaban, skor, summary) 100% bebas undefined/NaN', () => {
    const posisiList = ['jaga_antar', 'jaga_live', 'jaga_servis'] as const;
    const modeList = ['REMOTE', 'ONSITE'] as const;
    const now = Date.now();

    for (const posisi of posisiList) {
      for (const mode of modeList) {
        const questions = buildExamQuestions(posisi, mode, DEFAULT_BANK_SOAL, 2026);
        // 1. Cek payload runtime.questions (yang menyebabkan error sebelumnya!)
        assertFirestoreSafe({ questions }, `runtime.${posisi}.${mode}`);

        // 2. Cek payload client untuk setiap soal
        questions.forEach((q, idx) => {
          const clientQ = sanitizeQuestionForClient(q, idx, questions.length, now, now + q.durationSec * 1000, now);
          assertFirestoreSafe(clientQ, `clientQ.${posisi}.${mode}[${idx}]`);
          expect(clientQ.serverNow).toBe(now);
        });

        // 3. Cek payload jawaban (termasuk esai tanpa typingMetrics dan timeout tanpa pilihan)
        const answers = questions.map((q, idx) =>
          q.tipe === 'ESAI'
            ? gradeAnswer(q, { essayText: 'Saya tolak dengan sopan.', servedAt: now, answeredAt: now + 5000, timedOut: false })
            : gradeAnswer(q, {
                selectedOptionId: idx % 5 === 0 ? null : q.opsi?.[0]?.id ?? null,
                servedAt: now,
                answeredAt: now + 4000,
                timedOut: idx % 5 === 0,
              })
        );
        assertFirestoreSafe({ answers }, `answers.${posisi}.${mode}`);

        // 4. Cek hasil evaluasi + summary untuk COMPLETED & TERMINATED, tampilkanSkor true & false
        for (const status of ['COMPLETED', 'TERMINATED'] as const) {
          const scores = evaluateExamSession({
            posisi,
            mode,
            status,
            terminatedReason: status === 'TERMINATED' ? 'Keluar layar 3 kali' : undefined,
            questions,
            answers,
            violations: [],
            startedAt: now,
            finishedAt: now + 120000,
          });
          assertFirestoreSafe(scores, `scores.${posisi}.${mode}.${status}`);

          for (const tampilkanSkor of [true, false]) {
            const summary = buildCandidateSummary({
              nama: 'Tes User',
              posisi,
              mode,
              status,
              terminatedReason: status === 'TERMINATED' ? 'Keluar layar 3 kali' : undefined,
              scores,
              tampilkanSkor,
            });
            assertFirestoreSafe(summary, `summary.${posisi}.${mode}.${status}.${tampilkanSkor}`);
          }
        }
      }
    }

    // 5. Cek stripUndefinedDeep membersihkan objek kotor secara rekursif
    const dirty = { a: 1, b: undefined, nested: { c: 'ok', d: undefined, arr: [{ x: 1, y: undefined }] } };
    const cleaned = stripUndefinedDeep(dirty);
    assertFirestoreSafe(cleaned, 'stripUndefinedDeep');
    expect(cleaned).toEqual({ a: 1, nested: { c: 'ok', arr: [{ x: 1 }] } });
  });

  test('hitungUmurTahun & batas umur internal rahasia hanya menandai di rapor Owner, tidak bocor ke pelamar', () => {
    const refNow = Date.UTC(2026, 11, 3, 5, 0, 0); // 3 Des 2026 WIB
    expect(hitungUmurTahun('2000-05-10', refNow)).toBe(26);
    expect(hitungUmurTahun('2000-12-20', refNow)).toBe(25);
    expect(hitungUmurTahun('1995-01-01', refNow)).toBe(31);

    const flags = evaluateProfileFlags(
      'jaga_antar',
      { tanggalLahir: '1995-01-01', pendidikanTerakhir: 'sedang_kuliah', domisili: 'bandar_lampung' },
      { umurMin: 18, umurMaks: 27 }
    );
    expect(flags.some((f) => f.tone === 'bad' && f.label.includes('batas internal'))).toBe(true);
    expect(flags.some((f) => f.tone === 'warn' && f.label.includes('kuliah'))).toBe(true);

    // Pastikan ringkasan pelamar TIDAK membocorkan batas umur
    const summary = buildCandidateSummary({
      nama: 'Pelamar',
      posisi: 'jaga_antar',
      mode: 'REMOTE',
      status: 'COMPLETED',
      scores: {
        integritas: 90,
        psikologiSjt: 90,
        ketelitian: 90,
        teknisPs: 90,
        totalGabungan: 90,
        trustScore: 100,
        lieScaleHits: 0,
        lieScaleFlag: false,
        consistencyPairsTotal: 3,
        consistencyPairsMatched: 3,
        consistencyScore: 100,
        fatalFlags: [],
        profileFlags: flags,
        timingFlags: [],
        answeredCount: 48,
        totalQuestions: 48,
        totalDurationSec: 600,
        recommendation: 'REVIEW',
        recommendationReason: 'Umur di luar batas internal',
      },
      profil: { tanggalLahir: '1995-01-01', pendidikanTerakhir: 'sma_smk', domisili: 'bandar_lampung' },
      tampilkanSkor: true,
    });
    const serialized = JSON.stringify(summary).toLowerCase();
    expect(serialized).not.toContain('batas');
    expect(serialized).not.toContain('umur');
  });
});
