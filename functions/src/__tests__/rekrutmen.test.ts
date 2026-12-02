import {
  DEFAULT_BANK_SOAL,
  buildCandidateSummary,
  buildExamQuestions,
  evaluateExamSession,
  evaluateProfileFlags,
  generateParametricKetelitian,
  gradeAnswer,
  hitungJarakMeter,
  TOKO_COORD,
} from '../rekrutmenEngine';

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
});
