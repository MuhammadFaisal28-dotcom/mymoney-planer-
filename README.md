# MyMoney Planner 💰
> **Kelola Keuanganmu, Rencanakan Masa Depanmu**

Website **Personal Finance Planner** (Pengatur Keuangan Pribadi) yang dirancang khusus untuk penggunaan pribadi (single-user), sederhana, modern, bersih, dan lengkap. Dibuat dengan antarmuka 100% Bahasa Indonesia dan format mata uang Rupiah (`Rp1.000.000`).

---

## 🔒 Sistem Login & Keamanan Akun Pribadi

Website dilengkapi sistem autentikasi dan keamanan backend Python Flask yang ketat:
* **Halaman Login:** Ditampilkan pertama kali sebelum pengguna dapat masuk ke Dashboard.
* **Autentikasi Aman:** Password dienkripsi menggunakan hashing standar industri (`werkzeug.security` dengan PBKDF2/scrypt). Tidak ada password dalam bentuk plain text.
* **Session Login:** Dilengkapi proteksi `SESSION_COOKIE_HTTPONLY = True`, `SESSION_COOKIE_SAMESITE = 'Lax'`, dan masa berlaku sesi 7 hari.
* **Proteksi URL & Seluruh API:** Seluruh rute dashboard, transaksi, berkas struk, dan API ditolak (HTTP 401 atau dialihkan ke `/login`) jika pengguna belum login.
* **Perlindungan Percobaan Berulang (Brute Force Protection):** Pengguna yang salah memasukkan password sebanyak 5 kali berturut-turut akan dikunci sementara selama 15 menit.
* **Kredensial Default Awal:**
  * **Username:** `admin`
  * **Password Awal:** `admin123`
  *(Dapat diatur melalui variabel lingkungan `MYMONEY_ADMIN_USER` dan `MYMONEY_ADMIN_PASS`, atau diubah langsung di menu Pengaturan)*
* **Fitur Ganti Username & Password:** Tersedia di tab **⚙️ Pengaturan > Keamanan & Akun Administrator** dengan verifikasi password lama.
* **Tombol Keluar (Logout):** Tersedia di pojok kanan atas dan di bagian bawah sidebar untuk menghapus sesi sepenuhnya.

---

## 🌟 Konsep Utama & Indikator Keuangan

Website ini membantu Anda memantau dan mengontrol 8 pertanyaan finansial penting secara instan:
1. **Berapa saldo yang saya miliki sekarang?**  
   Menampilkan total uang riil yang dimiliki saat ini (Saldo Awal + Seluruh Pemasukan - Seluruh Pengeluaran).
2. **Berapa pemasukan saya setiap bulan?**  
   Menampilkan total seluruh pemasukan pada bulan yang dipilih.
3. **Berapa pengeluaran saya setiap bulan?**  
   Menampilkan total seluruh pengeluaran pada bulan yang dipilih.
4. **Berapa batas maksimal pengeluaran yang saya tentukan?**  
   Batas anggaran bulanan yang dapat disesuaikan per bulan atau menggunakan batas standar.
5. **Berapa sisa batas pengeluaran saya?**  
   Dihitung dari batas pengeluaran dikurangi pengeluaran yang sudah digunakan, lengkap dengan progress bar dan persentase penggunaan.
6. **Kegiatan atau kebutuhan apa yang akan datang?**  
   Daftar rencana kegiatan mendatang beserta prioritas (Wajib, Penting, Opsional).
7. **Berapa uang yang perlu disiapkan untuk kegiatan mendatang?**  
   Total estimasi budget untuk kebutuhan mendatang.
8. **Berapa perkiraan uang yang masih aman digunakan?**  
   **Aturan Emas:** Rencana kebutuhan **tidak langsung memotong saldo riil**. Uang Aman Digunakan dihitung dari:
   $$\text{Uang Aman Digunakan} = \text{Saldo Saat Ini} - \text{Total Rencana Pengeluaran Mendatang}$$

---

## 🚦 Sistem Peringatan Batas Pengeluaran
Progress bar dan notifikasi warna visual:
- 🟢 **0–69%**: **Aman**
- 🟡 **70–84%**: **Mulai Berhati-hati**
- 🟠 **85–99%**: **Hampir Mencapai Batas**
- 🔴 **100% atau lebih**: **Batas Telah Tercapai atau Terlampaui**

Contoh Notifikasi:
> ⚠️ **Kamu sudah menggunakan 85% dari batas pengeluaran bulan ini.**  
> Batas: Rp2.000.000 | Sudah digunakan: Rp1.700.000 | Sisa: Rp300.000

Selain itu, terdapat **Peringatan Saldo Minimum** jika saldo mendekati atau di bawah batas minimum (default: Rp1.000.000).

---

## 🧭 Menu & Fitur Lengkap

1. 🏠 **Dashboard Utama**
   - 5 Card Statistik: Saldo Saat Ini, Pemasukan Bulan Ini, Pengeluaran Bulan Ini, Sisa Batas Pengeluaran, Perkiraan Uang Aman Digunakan.
   - Grafik Cashflow (Pemasukan vs Pengeluaran 6 Bulan).
   - Diagram Donat Pengeluaran berdasarkan Kategori.
   - Banner Peringatan Cerdas (Batas Bulanan, Saldo Minimum, Pengingat Mendesak).
   - Transaksi Terbaru & Kegiatan Terdekat dengan tombol 1-klik "Realisasikan".

2. 📈 **Pemasukan**
   - Catat pemasukan: Nama, Jumlah, Tanggal, Kategori (Kiriman uang, Gaji, Kerja sampingan, Bonus, Lainnya), Catatan.
   - Saldo dan statistik otomatis bertambah.

3. 📉 **Pengeluaran**
   - Catat pengeluaran: Nama, Jumlah, Tanggal, Kategori, Catatan, dan **Upload Bukti Pengeluaran / Struk**.
   - Pratinjau struk (gambar & PDF).
   - Saldo, batas pengeluaran, dan laporan otomatis terupdate.

4. 📅 **Kalender Keuangan**
   - Kalender bulanan interaktif dengan indikator harian:
     - 💰 Pemasukan (Badge hijau)
     - 💸 Pengeluaran (Badge merah)
     - 📅 Kegiatan Rencana (Badge biru)
   - Klik tanggal mana saja untuk melihat detail seluruh aktivitas dan transaksi pada hari tersebut.

5. 🔔 **Pengingat & Rencana Mendatang**
   - Waktu pengingat fleksibel: Hari H, H-1, H-3, H-7.
   - Prioritas kegiatan: 🔴 Wajib, 🟡 Penting, 🟢 Opsional.
   - **Kegiatan Berulang (Recurring):** Otomatis membuat jadwal bulan berikutnya ketika diselesaikan (contoh: Kos, Internet, Langganan).
   - Dukungan **Web Notification Browser** untuk pengingat desktop/laptop.
   - Tombol 1-klik **Realisasikan**: Otomatis memindahkan rencana ke pengeluaran riil tanpa perlu mengetik ulang!

6. 💰 **Budget & Batas**
   - Atur batas pengeluaran bulanan.
   - Atur batas budget per kategori (contoh: Makanan Rp1.000.000, Transportasi Rp500.000, Kos Rp800.000).
   - Progress bar dan peringatan per kategori jika mendekati batas.

7. 🎯 **Target Tabungan**
   - Buat impian finansial (contoh: Laptop Baru, Dana Darurat).
   - Pantau target dan progres tabungan terkumpul.
   - Fitur cepat: Simpan Uang / Tarik Dana tabungan.

8. 📊 **Laporan Bulanan**
   - Total Pemasukan, Total Pengeluaran, Sisa Uang (Net Cashflow).
   - Pengeluaran Terbesar dan Kategori dengan Pengeluaran Terbesar.
   - **Perbandingan dengan Bulan Sebelumnya**: Informasi komparasi pengeluaran (contoh: *"Pengeluaran meningkat Rp500.000 dibanding bulan sebelumnya"*).
   - Grafik pengeluaran harian dan tabel distribusi kategori.
   - Tombol Cetak / Simpan PDF laporan.

9. ⚙️ **Pengaturan**
   - Atur Saldo Awal, Batas Saldo Minimum, dan Default Batas Bulanan.
   - Kelola kategori kustom (tambah & hapus).
   - **Cadangan & Pemulihan (Backup & Restore):** Unduh atau pulihkan seluruh data dalam format JSON.
   - Opsi Atur Ulang Data ke awal.

---

## 🚀 Cara Menjalankan Website

### Cara Cepat (Windows):
Cukup klik ganda pada file:
```
run.bat
```
Atau di PowerShell:
```powershell
.\start.ps1
```

### Cara Manual via Terminal:
1. Pastikan Python sudah terinstal di komputer.
2. Jalankan perintah:
```bash
python app.py
```
3. Buka browser dan kunjungi:
```
http://localhost:5000
```

---

## 🛠️ Teknologi yang Digunakan
- **Backend:** Python Flask
- **Database:** SQLite (persisten, tersimpan di `mymoney.db`, aman saat aplikasi ditutup)
- **Frontend:** HTML5, CSS3 Modern (Desain responsif untuk laptop dan smartphone), Vanilla JavaScript
- **Grafik:** Chart Engine ganda (Dukungan Chart.js dengan Fallback Canvas 2D Native murni sehingga berfungsi 100% baik online maupun offline)
- **Penyimpanan Berkas:** Direktori `uploads/` untuk struk/bukti transaksi

# Panduan Membuat Shortcut Desktop MyMoney Planner 🖥️💰

Aplikasi **MyMoney Planner** kini dapat dijalankan secara instan langsung dari Desktop Windows Anda tanpa perlu membuka VS Code atau terminal.

---

## Cara 1: Menggunakan Pembuat Shortcut Otomatis (1-Klik)

1. Buka folder proyek ini:
   ```text
   C:\Users\muham\OneDrive\Documents\DDP 2\Peruangan
   ```
2. Klik ganda file:
   ```text
   Buat_Shortcut_Desktop.bat
   ```
3. Shortcut bernama **MyMoney Planner** dengan logo koin emas resmi (`MyMoney_Planner_Icon_Besar.ico`) akan otomatis dibuat di Desktop Anda!

---

## Cara 2: Membuat Shortcut Manual di Windows

Jika Anda ingin membuatnya secara manual:

1. Di dalam folder proyek, cari file **`MyMoney.bat`** (atau `MyMoney` tipe *Windows Batch File*).
2. **Klik kanan** pada file `MyMoney.bat`.
3. Pilih **Kirim ke (Send to)** $\rightarrow$ **Desktop (buat pintasan / create shortcut)**.
4. Buka Desktop Anda, lalu **klik kanan** pada shortcut yang baru muncul $\rightarrow$ pilih **Properties (Properti)**.
5. Pada tab **Shortcut**, klik tombol **Change Icon... (Ganti Ikon...)**.
6. Klik **Browse...**, lalu pilih file icon:
   ```text
   C:\Users\muham\OneDrive\Documents\DDP 2\Peruangan\MyMoney_Planner_Icon_Besar.ico
   ```
7. Klik **OK**, lalu klik **Apply** dan **OK**.
8. Ubah nama shortcut tersebut menjadi **"MyMoney Planner"**.

---

## Cara Menjalankan & Menghentikan Aplikasi

* **Untuk Membuka:**  
  Cukup klik ganda ikon **MyMoney Planner** di Desktop. Server akan aktif di latar belakang dan browser akan otomatis terbuka ke `http://localhost:5000`. Jika server sudah berjalan, aplikasi tidak akan membuka server ganda, melainkan langsung menampilkan browser.

* **Untuk Menghentikan Server:**  
  Jika sewaktu-waktu ingin mematikan server lokal, klik ganda file:
  ```text
  Stop_MyMoney.bat
  ```

