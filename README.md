# TETRIS — Open Source Browser Edition

Game Tetris modern yang berjalan langsung di browser. Dibuat dengan **HTML, CSS, dan JavaScript murni** — tanpa framework, tanpa build step, tanpa dependensi, tanpa iklan, dan tanpa tracking.

![Tampilan desktop](assets/gameplay.png)

<p align="center">
  <img src="assets/mobile.png" width="300" alt="Tampilan mobile dengan kontrol sentuh" />
</p>

## Fitur

- **Super Rotation System (SRS)** lengkap dengan wall kick — putaran terasa seperti Tetris modern.
- **7-bag randomizer** agar setiap potongan muncul dengan distribusi adil.
- **Hold piece**, antrean **5 potongan berikutnya**, dan **ghost piece**.
- **T-spin**, **back-to-back**, **combo**, dan **perfect clear** dengan perhitungan skor resmi.
- **Level & gravitasi progresif** — naik level setiap 10 baris.
- **Lock delay** 500 ms dengan batas reset, plus **DAS/ARR** untuk pergerakan yang presisi.
- **Efek suara** disintesis langsung dengan Web Audio API (bisa dimatikan).
- **Kontrol keyboard dan sentuh** — responsif di desktop, tablet, dan ponsel.
- **High score** tersimpan di `localStorage`.
- **Nol dependensi eksternal** — bisa dimainkan offline dengan membuka file HTML.

## Cara menjalankan

### Cara tercepat

Unduh repo ini, lalu buka `index.html` di browser (klik dua kali). Semua fitur berjalan tanpa server karena tidak ada modul atau permintaan jaringan.

### Dengan server lokal (opsional)

```bash
# Python 3
python -m http.server 8000

# atau Node.js
npx serve .
```

Buka <http://localhost:8000>.

## Kontrol

| Aksi | Keyboard | Sentuh |
| --- | --- | --- |
| Geser kiri / kanan | `←` / `→` | Tombol **Kiri** / **Kanan** |
| Turun perlahan | `↓` | Tombol **Bawah** |
| Putar searah jarum jam | `↑` atau `X` | Tombol **Putar** |
| Putar berlawanan arah | `Z` atau `Ctrl` | — |
| Hard drop | `Space` | Tombol **Drop** |
| Simpan / tukar hold | `C` atau `Shift` | Tombol **Hold** |
| Jeda / lanjut | `P` atau `Esc` | Tombol jeda di header |
| Mulai ulang | `R` | Tombol ulangi di header |
| Matikan / nyalakan suara | `M` | Tombol speaker |

> Saat overlay mulai/jeda/game over tampil, tekan `Enter` atau `Space` untuk melanjutkan.

## Skor

Semua nilai dikalikan dengan level saat ini.

| Aksi | Poin dasar |
| --- | --- |
| Single / Double / Triple | 100 / 300 / 500 |
| Tetris (4 baris) | 800 |
| T-spin | 400 |
| T-spin Single / Double / Triple | 800 / 1200 / 1600 |
| T-spin Mini | 100 |
| T-spin Mini Single / Double | 200 / 400 |
| Combo | 50 × combo |
| Soft drop | 1 per sel |
| Hard drop | 2 per sel |

**Back-to-back** (Tetris atau T-spin berturut-turut) memberi bonus **1,5×**. **Perfect clear** menambahkan bonus 800–2000 poin (3200 untuk B2B Tetris perfect clear).

## Struktur proyek

```text
tetris/
├── index.html          # Markup & overlay
├── css/
│   └── style.css       # Semua styling, tema, dan layout responsif
├── js/
│   ├── pieces.js       # Data tetromino, warna, tabel SRS, skor dasar
│   ├── audio.js        # Synthesizer Web Audio (tanpa file suara)
│   └── game.js         # Logika game, render canvas, input, UI
├── assets/             # Screenshot untuk README
├── favicon.svg
├── LICENSE
└── README.md
```

## Kustomisasi

- **Warna potongan** — ubah `COLORS` di `js/pieces.js`.
- **Kecepatan jatuh** — ubah fungsi `gravityMs(level)` di `js/game.js` (milidetik per baris).
- **Lock delay & DAS** — konstanta `LOCK_DELAY`, `MAX_LOCK_RESETS`, `DAS`, dan `ARR` di `js/game.js`.
- **Jumlah potongan berikutnya** — `NEXT_COUNT` di `js/game.js`.
- **Tema visual** — variabel CSS di bagian `:root` pada `css/style.css` (`--cyan`, `--violet`, `--pink`, dan lainnya).

## Deploy

### GitHub Pages

1. Buat repository baru dan unggah seluruh isi folder ini.
2. Buka **Settings → Pages**.
3. Pada **Build and deployment**, pilih **Deploy from a branch**.
4. Pilih branch `main` dan folder `/ (root)`, lalu simpan.
5. Situs akan tersedia di `https://<username>.github.io/<repo>/`.

### Netlify / Vercel / Cloudflare Pages

Tarik dan lepas folder proyek ke dashboard platform tersebut. Tidak perlu build command atau output directory — semuanya file statis.

## Mode debug

Tambahkan `?debug` pada URL untuk mengekspos `window.__TETRIS__` di konsol:

```text
index.html?debug
```

Berguna untuk menguji line clear, skor, atau state game tanpa menunggu potongan jatuh.

## Lisensi

Dirilis di bawah [MIT License](LICENSE). Silakan gunakan, modifikasi, dan distribusikan secara bebas.

Tetris adalah merek dagang **The Tetris Company**. Proyek ini adalah implementasi fan-made untuk tujuan edukasi dan tidak berafiliasi dengan pemegang merek.

## Kontribusi

Kontribusi sangat terbuka. Agar mudah ditinjau:

1. Pertahankan gaya **vanilla JavaScript** tanpa dependensi baru.
2. Uji di desktop dan lebar layar ponsel.
3. Jelaskan perubahan perilaku di pull request.

Selamat bermain! 🎮
