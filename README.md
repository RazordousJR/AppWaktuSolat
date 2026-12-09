# Waktu Solat Malaysia

App Bahasa Melayu untuk melihat waktu solat hari ini mengikut zon, mengira hari ke Ramadan dan mencari arah kiblat melalui kamera belakang. Buka app dan benarkan lokasi tepat untuk pemilihan zon automatik. Pemilih zon boleh digunakan sekiranya lokasi disekat atau tidak dapat dipadankan.

[Muat turun APK terkini dari GitHub Releases](https://github.com/RazordousJR/AppWaktuSolat/releases/latest)

## Peringatan, azan dan gambar

- Hidupkan mana-mana suis di **Peringatan solat**, kemudian benarkan notifikasi dan penggera tepat apabila app memintanya. Android menggunakan jadual zon terakhir yang dipilih, termasuk apabila skrin app ditutup. Buka semula app selepas paksa henti atau selepas bertukar kawasan supaya zon dan penggera disemak.
- Azan menggunakan kelantangan penggera telefon. Tekan **Hentikan azan** pada notifikasi untuk menghentikan rakaman semasa. Rakaman yang sama digunakan untuk kelima-lima waktu, daripada [Beautiful adhan oleh Adam-synagda](https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg), berlesen [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- Buka kamera di **Gambar momen solat**, tangkap gambar, semak pratonton dan tekan **Kongsi ke Instagram**. Pilih Instagram dalam menu Android jika app itu dipasang dan menawarkan perkongsian foto. Penerbitan disahkan di Instagram.

## Pelayar

```sh
npm ci
npm start
```

Buka [preview tempatan](http://localhost:4173/). Kamera dan lokasi memerlukan konteks selamat seperti HTTPS atau localhost. Paparan kiblat langsung memerlukan telefon dengan kompas. Versi pelayar menggunakan rujukan arah yang disediakan oleh peranti. Versi Android membetulkan deklinasi magnet melalui Android GeomagneticField.

```sh
npm test
npm run test:browser
```

Ujian pelayar menggunakan Chrome yang dipasang dan pelayan tempatan yang sedang berjalan. Ujian mengambil jadual rasmi untuk tarikh semasa, menggunakan GPS dan kamera ujian, serta mensimulasikan putaran kompas. Hasil disimpan dalam `evidence/`.

## Android

Projek Gradle menggunakan Android SDK 36, Build Tools 36.0.0, Gradle 8.13 dan JDK 17 atau 21. Tetapkan `ANDROID_HOME` kepada direktori SDK.

```sh
gradle :android:assembleDebug
```

Untuk binaan bertandatangan, tetapkan pemboleh ubah persekitaran `SOLAT_KEYSTORE` dan `SOLAT_KEY_PASSWORD`. Keystore perlu mengandungi alias `upload`. Jalankan `gradle :android:assembleRelease :android:bundleRelease`. Simpan kunci dan kata laluan di tempat persendirian untuk kemas kini versi. APK untuk pemasangan terus dan AAB untuk Play Console dihasilkan di bawah `android/build/outputs/`.

## Sumber dan data

- Jadual bulanan diambil terus daripada [Portal e-Solat JAKIM](https://www.e-solat.gov.my/). Jadual zon yang berjaya diterima disimpan setempat untuk capaian semula.
- Tarikh 1 Ramadan 1448H ialah 8 Februari 2027 menurut [Takwim JAKIM 2027](https://www.e-solat.gov.my/portalassets/files/Tarikh%20Penting%20Islam2027.pdf). Tarikh tertakluk pada pengisytiharan rasmi. Kemaskini entri takwim dalam `web/core.js` apabila takwim seterusnya tersedia.
- Kod dan senarai zon diperoleh daripada Portal e-Solat. Geometri daerah dan padanan zon daripada [simplesolat-data](https://github.com/ragibkl/simplesolat-data), termasuk data [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) dan [geoBoundaries](https://www.geoboundaries.org/). Sempadan ialah anggaran komuniti. Rujuk pilihan zon rasmi jika berada dekat sempadan.
- Untuk memuat semula peta, simpan HTML utama e-Solat, [GeoJSON daerah](https://simplesolat-data.netlify.app/geojson/MY-adm2-geojson-20261101.json) dan [pemetaan kod](https://simplesolat-data.netlify.app/mappings/MY-adm2-mapping-20261101.json). Jalankan `node scripts/update-zones.mjs portal.html geo.json mapping.json` dan uji hasil.
- App memproses koordinat dan imej kamera pada peranti. Permintaan jadual kepada e-Solat mengandungi kod zon. Kod zon dan jadual disimpan setempat. App tidak menggunakan analitik atau akaun pengguna.

## Lesen

Kod asal projek dilesenkan di bawah [Lesen MIT](LICENSE). Sumber dan bahan pihak ketiga tertakluk pada syarat masing-masing.

- Fail zon `web/data/zones.json` boleh dimuat turun terus daripada repositori. Fail ini mengandungi data [© OpenStreetMap contributors, ODbL 1.0](https://www.openstreetmap.org/copyright) dan [geoBoundaries, CC BY 4.0](https://www.geoboundaries.org/). Lihat juga [lesen simplesolat-data](web/data/LICENSE.simplesolat) untuk sumbangan projek itu.
- Rakaman azan oleh Adam-synagda dikeluarkan di bawah [CC0](https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg).
