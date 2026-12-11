import { normalisasiBulanTahun, terapkanDenda, validasiDenda, NOMINAL_MAKS_DENDA } from '../dendaAbsen';

const EMAIL = 'budi@gmail.com';
const inputTelat = {
  jenis: 'TELAT',
  bulanTahun: '12/26',
  nominal: 3000,
  ket: '[Auto-Sistem] Telat absen masuk (10:20) - Telat 20m (efektif 5m). Shift: Pagi',
  idempKey: `lateCheckin_${EMAIL}_2026-12-11_Pagi`,
  photoUrl: 'https://firebasestorage.googleapis.com/x.jpg',
  lateMinutes: 20,
  effectiveLate: 5,
  shift: 'Pagi',
  waktuAbsen: '10:20 - Jumat',
};

describe('dendaAbsen — denda otomatis hanya bisa ditambah', () => {
  it('menormalkan bulan gaji ke MM/YY', () => {
    expect(normalisasiBulanTahun('2/2026')).toBe('02/26');
    expect(normalisasiBulanTahun(' 12/26 ')).toBe('12/26');
  });

  it('menerima denda telat yang valid', () => {
    const { jenis, bulanTahun, denda } = validasiDenda(EMAIL, inputTelat, 1_000);
    expect(jenis).toBe('TELAT');
    expect(bulanTahun).toBe('12/26');
    expect(denda).toMatchObject({ nominal: 3000, _isAutoSistem: true, _lateMinutes: 20, _shift: 'Pagi' });
  });

  it('menolak nominal nol, minus, atau di atas batas', () => {
    for (const nominal of [0, -5000, NOMINAL_MAKS_DENDA + 1, Number.NaN]) {
      expect(() => validasiDenda(EMAIL, { ...inputTelat, nominal })).toThrow();
    }
  });

  it('menolak kunci denda milik orang lain atau jenis lain', () => {
    expect(() => validasiDenda(EMAIL, { ...inputTelat, idempKey: 'lateCheckin_andi@gmail.com_2026-12-11' })).toThrow();
    expect(() => validasiDenda(EMAIL, { ...inputTelat, idempKey: `dendaBolos_2026-12-11_${EMAIL}` })).toThrow();
    expect(() => validasiDenda(EMAIL, { ...inputTelat, jenis: 'BONUS' })).toThrow();
    expect(() => validasiDenda(EMAIL, { ...inputTelat, ket: 'Potongan manual' })).toThrow();
  });

  it('membuat dokumen gaji baru bila belum ada', () => {
    const { denda } = validasiDenda(EMAIL, inputTelat);
    const hasil = terapkanDenda(undefined, '12/26', denda, 'now');
    expect(hasil.status).toBe('DITAMBAH');
    if (hasil.status !== 'DITAMBAH') return;
    expect(hasil.payload.salaryRevision).toBe(1);
    expect(hasil.payload.records[0].gajiPengurangan).toEqual([denda]);
  });

  it('menambah ke bulan yang ada tanpa menyentuh gaji pokok / tambahan', () => {
    const { denda } = validasiDenda(EMAIL, inputTelat);
    const data = {
      salaryRevision: 7,
      gajiPokok: 2_000_000,
      records: [{ id: 'r1', bulanTahun: '12/26', gajiPokok: 2_000_000, gajiTambahan: [{ id: 't', nominal: 50_000 }], gajiPengurangan: [{ id: 'p', nominal: 1000 }] }],
    };
    const hasil = terapkanDenda(data, '12/26', denda, 'now');
    expect(hasil.status).toBe('DITAMBAH');
    if (hasil.status !== 'DITAMBAH') return;
    expect(hasil.payload.salaryRevision).toBe(8);
    expect(hasil.payload.records[0].gajiTambahan).toEqual([{ id: 't', nominal: 50_000 }]);
    expect(hasil.payload.records[0].gajiPengurangan).toHaveLength(2);
    expect(hasil.payload.gajiPokok).toBe(2_000_000);
  });

  it('idempoten dan menghormati bulan yang sudah tutup buku', () => {
    const { denda } = validasiDenda(EMAIL, inputTelat);
    const sudah = { records: [{ bulanTahun: '12/26', gajiPengurangan: [{ ...denda }] }] };
    expect(terapkanDenda(sudah, '12/26', denda, 'now').status).toBe('SUDAH_ADA');
    const tutup = { records: [{ bulanTahun: '12/26', tutupBuku: true, gajiPengurangan: [] }] };
    expect(terapkanDenda(tutup, '12/26', denda, 'now').status).toBe('TUTUP_BUKU');
  });
});
