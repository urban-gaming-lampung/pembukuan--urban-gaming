import {
  DEFAULT_BANK_SOAL,
  analisisNik,
  buildCandidateSummary,
  buildExamQuestions,
  evaluateExamSession,
  evaluateProfileFlags,
  evaluateTahap1Screening,
  generateParametricKetelitian,
  gradeAnswer,
  hitungJarakMeter,
  hitungUmurTahun,
  maskNik,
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

  test('evaluateProfileFlags menandai domisili luar Bandar Lampung & motor sebagai bad, sedangkan SIM C & merokok sebagai pertimbangan (warn)', () => {
    const flags = evaluateProfileFlags('jaga_antar', {
      domisili: 'luar_kota',
      punyaKtp: 'tidak',
      merokok: 'ya_berat',
      kerja10Jam: 'keberatan',
      punyaMotor: 'tidak_ada',
      punyaSimC: 'tidak',
    });
    expect(flags.filter((f) => f.tone === 'bad').length).toBe(4);
    expect(flags.filter((f) => f.tone === 'warn').length).toBe(2);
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

  test('analisisNik & maskNik memvalidasi struktur 16 digit NIK serta cross-check lunak tanggal lahir', () => {
    const refNow = Date.UTC(2026, 11, 8, 5, 0, 0); // 8 Des 2026

    // NIK valid laki-laki Bandar Lampung (15 Agt 2003)
    const okMale = analisisNik('1871011508030004', '2003-08-15', refNow);
    expect(okMale.validFormat).toBe(true);
    expect(okMale.provinsi).toBe('Lampung');
    expect(okMale.kabKota).toBe('Kota Bandar Lampung');
    expect(okMale.gender).toBe('L');
    expect(okMale.nikDobYmd).toBe('2003-08-15');
    expect(okMale.dobMatchesNik).toBe(true);
    expect(maskNik('1871011508030004')).toBe('1871********0004');
    assertFirestoreSafe(okMale, 'nikMale');

    // NIK valid perempuan (+40 pada tanggal: 15 + 40 = 55) tapi tgl lahir input beda -> validFormat tetap true, dobMatchesNik false
    const mismatchFemale = analisisNik('1871055508020002', '2002-08-16', refNow);
    expect(mismatchFemale.validFormat).toBe(true);
    expect(mismatchFemale.gender).toBe('P');
    expect(mismatchFemale.nikDobYmd).toBe('2002-08-15');
    expect(mismatchFemale.dobMatchesNik).toBe(false);

    // NIK palsu / format salah wajib ditolak
    expect(analisisNik('187101150803000', null, refNow).validFormat).toBe(false); // 15 digit
    expect(analisisNik('1111111111111111', null, refNow).validFormat).toBe(false); // repetitif
    expect(analisisNik('1871011508030000', null, refNow).validFormat).toBe(false); // akhiran 0000
    expect(analisisNik('9971011508030001', null, refNow).validFormat).toBe(false); // provinsi tidak dikenal
    expect(analisisNik('1871013102030001', null, refNow).validFormat).toBe(false); // 31 Feb tidak valid
  });

  test('evaluateTahap1Screening menegakkan syarat Bandar Lampung, 18-30 thn (prioritas <=25), tinggal ortu/rumah sendiri, dan motor', () => {
    const refNow = Date.UTC(2026, 11, 8, 5, 0, 0); // 8 Des 2026

    const baseProfil = {
      tempatLahir: 'Bandar Lampung',
      tanggalLahir: '2004-05-10', // 22 tahun -> prioritas <= 25
      domisili: 'bandar_lampung',
      kecamatan: 'Langkapura',
      kelurahan: 'Gunung Terang',
      alamatLengkap: 'Jl. Purnawirawan Gg. 1',
      statusTinggal: 'orang_tua',
      punyaMotor: 'milik_sendiri',
      punyaSimC: 'aktif',
      merokok: 'tidak',
    };

    // 1. Kandidat ideal umur 22 -> lolos + prioritas <= 25
    const ideal = evaluateTahap1Screening({ posisi: 'jaga_antar', profil: baseProfil, nowMs: refNow });
    expect(ideal.passed).toBe(true);
    expect(ideal.prioritasUmur).toBe(true);
    expect(ideal.failedReasons).toHaveLength(0);
    expect(ideal.considerations).toHaveLength(0);
    assertFirestoreSafe(ideal, 'screening.ideal');

    // 2. Umur 28 (26..30) -> lolos, bukan prioritas <= 25
    const umur28 = evaluateTahap1Screening({
      posisi: 'jaga_antar',
      profil: { ...baseProfil, tanggalLahir: '1998-05-10' },
      nowMs: refNow,
    });
    expect(umur28.passed).toBe(true);
    expect(umur28.prioritasUmur).toBe(false);

    // 3. Umur 17 (<18) dan umur 31 (>30) -> gugur Tahap 1
    expect(
      evaluateTahap1Screening({ posisi: 'jaga_antar', profil: { ...baseProfil, tanggalLahir: '2009-05-10' }, nowMs: refNow }).passed
    ).toBe(false);
    expect(
      evaluateTahap1Screening({ posisi: 'jaga_antar', profil: { ...baseProfil, tanggalLahir: '1995-05-10' }, nowMs: refNow }).passed
    ).toBe(false);

    // 4. Luar Kota Bandar Lampung -> gugur
    expect(
      evaluateTahap1Screening({ posisi: 'jaga_antar', profil: { ...baseProfil, domisili: 'lampung_selatan' }, nowMs: refNow }).passed
    ).toBe(false);

    // 5. Kost / Kontrak / Saudara -> gugur; Rumah milik sendiri -> LOLOS dengan pertimbangan
    expect(
      evaluateTahap1Screening({ posisi: 'jaga_antar', profil: { ...baseProfil, statusTinggal: 'kost' }, nowMs: refNow }).passed
    ).toBe(false);
    const rumahSendiri = evaluateTahap1Screening({
      posisi: 'jaga_antar',
      profil: { ...baseProfil, statusTinggal: 'rumah_sendiri' },
      nowMs: refNow,
    });
    expect(rumahSendiri.passed).toBe(true);
    expect(rumahSendiri.considerations.some((c) => c.toLowerCase().includes('rumah milik sendiri'))).toBe(true);

    // 6. Motor bergantian keluarga, belum punya SIM C, merokok, dan Tgl Lahir beda NIK -> TETAP LOLOS (masuk pertimbangan)
    const nikMismatch = analisisNik('1871011005030004', '2004-05-10', refNow);
    const pertimbangan = evaluateTahap1Screening({
      posisi: 'jaga_antar',
      profil: {
        ...baseProfil,
        punyaMotor: 'pinjam_keluarga',
        punyaSimC: 'tidak',
        merokok: 'ya_berat',
      },
      nikAnalysis: nikMismatch,
      nowMs: refNow,
    });
    expect(pertimbangan.passed).toBe(true);
    expect(pertimbangan.considerations.length).toBeGreaterThanOrEqual(4);
    assertFirestoreSafe(pertimbangan, 'screening.pertimbangan');

    // 7. Belum punya motor untuk antar jemput -> gugur
    expect(
      evaluateTahap1Screening({ posisi: 'jaga_antar', profil: { ...baseProfil, punyaMotor: 'tidak_ada' }, nowMs: refNow }).passed
    ).toBe(false);
  });
});
