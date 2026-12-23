# Helix Pulse 3D

Dikey (portrait) formatta, **Three.js + TypeScript + Vite + Capacitor** ile geliştirilmiş, **iOS App Store** yayınına uygun 3D mobil arcade oyunu.

## Özellikler
- Tek parmakla sürükleyip döndürme + pürüzsüz atalet (masaüstünde `←`/`→` veya `A`/`D` tuşlarıyla da oynanabilir).
- **Kombo & Parçalama (Fever Smash):** Üst üste 2+ boşluktan geçtiğinizde top alevlenir; sonraki çarpmada tehlikeli blok dahil tüm halkayı parçalar.
- **Seviye İlerlemesi:** Hareketli/salınımlı halkalar, toplanabilir 3D elmaslar ve artan zorluk.
- **Mağaza:** 5 farklı tema ve 5 farklı top görünümü (elmaslarla açılır, cihazda saklanır).
- **Ses & Haptics:** Harici ses dosyası gerektirmeyen Web Audio API efektleri ve `@capacitor/haptics` dokunsal geri bildirim.
- **App Store Hazırlığı:** `viewport-fit=cover`, safe-area-inset desteği, tamamen çevrimdışı çalışma (kişisel veri toplamaz) ve Capacitor iOS yapılandırması.

## Yerel Çalıştırma
```bash
npm install
npm run dev
```
Tarayıcıda `http://localhost:5173` adresini açın. Masaüstünde 9:16 dikey mobil çerçevede açılır.

## Üretim Derlemesi
```bash
npm run build
```

## iOS App Store'a Gönderim (macOS + Xcode gerekir)
1. iOS platformunu ekleyin:
   ```bash
   npx cap add ios
   ```
2. Web derlemesini iOS projesine aktarın:
   ```bash
   npm run cap:sync
   ```
3. Xcode'da açın:
   ```bash
   npx cap open ios
   ```
4. Xcode ayarları:
   - **Signing & Capabilities** → Apple Developer hesabınızı ve `com.helixpulse.game` (veya kendi) Bundle Identifier'ınızı seçin.
   - **General → Supported Destinations** → yalnızca **Portrait** yönünü açık bırakın.
   - Uygulama ikonunu `AppIcon` asset'ine 1024×1024 PNG olarak ekleyin (`public/icon.svg` dosyasından dışa aktarabilirsiniz).
   - **Product → Archive** → App Store Connect'e yükleyin.
