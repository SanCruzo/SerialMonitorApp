import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

const { UsbSerialModule } = NativeModules;

console.log('🚀 === YENİ USB SERIAL SİSTEMİ v2.0 ===');
console.log('Platform:', Platform.OS);
console.log('UsbSerialModule:', UsbSerialModule);
console.log('Available methods:', UsbSerialModule ? Object.keys(UsbSerialModule) : 'NULL');

// DETAYLI KONTROL
if (UsbSerialModule) {
  console.log('🔍 DETAYLI KONTROL:');
  console.log('- getDeviceList:', typeof UsbSerialModule.getDeviceList);
  console.log('- requestPermission:', typeof UsbSerialModule.requestPermission);
  console.log('- connectDevice:', typeof UsbSerialModule.connectDevice);
  console.log('- write:', typeof UsbSerialModule.write);
  console.log('- read:', typeof UsbSerialModule.read);
  console.log('- disconnect:', typeof UsbSerialModule.disconnect);
}

console.log('🎯 YENİ SİSTEM AKTİF!');

const UsbSerial = {
  // Cihazları listele
  getDeviceList: () => {
    if (Platform.OS !== 'android') return Promise.resolve([]);
    if (!UsbSerialModule || !UsbSerialModule.getDeviceList) {
      console.error('getDeviceList metodu yok!');
      return Promise.resolve([]);
    }
    return UsbSerialModule.getDeviceList();
  },

  // İzin iste
  requestPermission: (deviceId) => {
    if (Platform.OS !== 'android') return Promise.resolve(false);
    if (!UsbSerialModule || !UsbSerialModule.requestPermission) {
      console.error('requestPermission metodu yok!');
      return Promise.resolve(false);
    }
    return UsbSerialModule.requestPermission(deviceId);
  },

  // Bağlan
  connectDevice: (deviceId, options = {}) => {
    if (Platform.OS !== 'android') return Promise.resolve(false);
    if (!UsbSerialModule || !UsbSerialModule.connectDevice) {
      console.error('connectDevice metodu yok!');
      return Promise.resolve(false);
    }

    const { baudRate = 115200, dataBits = 8, stopBits = 1, parity = 0 } = options;
    
    console.log('Bağlanılıyor:', { deviceId, baudRate, dataBits, stopBits, parity });
    
    return UsbSerialModule.connectDevice(deviceId, baudRate, dataBits, stopBits, parity)
      .then(result => {
        console.log('Bağlantı sonucu:', result);
        return result;
      })
      .catch(error => {
        console.error('Bağlantı hatası:', error);
        throw error;
      });
  },

  // Bağlantıyı kes
  disconnect: () => {
    if (Platform.OS !== 'android') return Promise.resolve(true);
    if (!UsbSerialModule) {
      console.warn('UsbSerialModule yok, disconnect yapılamıyor');
      return Promise.resolve(true);
    }

    // Mevcut metodları dene
    if (UsbSerialModule.disconnect) {
      return UsbSerialModule.disconnect();
    } else if (UsbSerialModule.removeListeners) {
      UsbSerialModule.removeListeners();
      return Promise.resolve(true);
    } else {
      console.warn('Disconnect metodu bulunamadı');
      return Promise.resolve(true);
    }
  },

  // Veri gönder
  write: (data) => {
    if (Platform.OS !== 'android') return Promise.resolve(false);
    if (!UsbSerialModule) {
      console.error('UsbSerialModule yok!');
      return Promise.reject(new Error('UsbSerialModule yok'));
    }

    console.log('Gönderilecek veri:', data);
    console.log('Mevcut metodlar:', Object.keys(UsbSerialModule));

    // Tüm olası write metodlarını dene
    const methods = ['write', 'writeData', 'sendData', 'writeBytes', 'send'];
    
    for (const method of methods) {
      if (UsbSerialModule[method]) {
        console.log(`${method} metodu kullanılıyor`);
        try {
          return UsbSerialModule[method](data);
        } catch (err) {
          console.warn(`${method} hatası:`, err);
        }
      }
    }

    console.error('Hiçbir write metodu çalışmadı!');
    return Promise.reject(new Error('Write metodu bulunamadı'));
  },

  // Veri oku (manuel) - DETAYLI DEBUG
  read: () => {
    if (Platform.OS !== 'android') return Promise.resolve('');
    if (!UsbSerialModule) {
      console.error('❌ UsbSerialModule yok!');
      return Promise.resolve('');
    }

    console.log('🔍 UsbSerialModule mevcut metodlar:', Object.keys(UsbSerialModule));
    
    if (UsbSerialModule.read) {
      console.log('✅ read metodu bulundu, çağrılıyor...');
      return UsbSerialModule.read()
        .then(data => {
          console.log('📡 JAVA\'DAN GELEN VERİ:');
          console.log('  - Raw data:', data);
          console.log('  - Type:', typeof data);
          console.log('  - Length:', data ? data.length : 'NULL');
          console.log('  - Is empty?', !data || data.length === 0);
          console.log('  - String value:', String(data));
          
          if (data && data.length > 0) {
            console.log('🎉 VERİ ALINDI! İlk 100 karakter:', data.substring(0, 100));
          } else {
            console.log('⚠️ Boş veri döndü');
          }
          
          return data || '';
        })
        .catch(err => {
          console.error('❌ read() Promise hatası:', err);
          console.error('Hata detayları:', err.message, err.code);
          return '';
        });
    } else {
      console.error('❌ read metodu bulunamadı!');
      console.log('Mevcut metodlar:', Object.keys(UsbSerialModule));
      return Promise.resolve('');
    }
  },

  // Veri dinleyici ekle - Önce native event, yoksa SimpleUsbTerminal polling
  addDataListener: (callback) => {
    if (Platform.OS !== 'android') return { remove: () => {} };
    if (!UsbSerialModule) {
      console.error('UsbSerialModule yok!');
      return { remove: () => {} };
    }

    // Önce native event yolunu dene
    try {
      const eventEmitter = new NativeEventEmitter(UsbSerialModule);
      const sub = eventEmitter.addListener('onSerialData', (event) => {
        try {
          const data = event && event.data ? String(event.data) : '';
          if (data) callback({ data });
        } catch (e) {
          console.warn('onSerialData parse hatası:', e);
        }
      });
      console.log('✅ Native onSerialData event dinleyicisi aktif');
      return { remove: () => sub.remove() };
    } catch (e) {
      console.warn('Native event dinleyicisi açılamadı, polling kullanılacak');
    }
    
    let isActive = true;
    
    // SimpleUsbTerminal tarzı sürekli okuma
    const directRead = async () => {
      if (!isActive) return;
      
      try {
        console.log('🔍 Direct read denemesi...');
        // Direct read - SimpleUsbTerminal: len = port.read(response, READ_WAIT_MILLIS);
        const data = await UsbSerial.read();
        
        console.log('🔍 Read sonucu:', {
          data: data,
          type: typeof data,
          length: data ? data.length : 'NULL',
          isEmpty: !data || data.length === 0
        });
        
        if (data && data.length > 0) {
          console.log('📡 Direct read başarılı! Veri:', data.substring(0, 100));
          // SimpleUsbTerminal formatında callback
          callback({ data: String(data) });
        } else {
          console.log('⚠️ Direct read: veri yok veya boş');
        }
      } catch (error) {
        console.warn('❌ Direct read hatası:', error.message);
      }
      
      // STM32 sürekli polling - 20ms (çok hızlı)
      if (isActive) {
        setTimeout(directRead, 20);
      }
    };
    
    // İlk okumayı başlat
    console.log('✅ Polling read sistemi başlatılıyor...');
    setTimeout(directRead, 1000);
    
    return {
      remove: () => {
        isActive = false;
        console.log('Direct read sistemi durduruldu');
      }
    };
  },

  // Hata dinleyici - DÜZELTME: addListener 1 argüman bekliyor
  addErrorListener: (callback) => {
    if (Platform.OS !== 'android') return { remove: () => {} };
    if (!UsbSerialModule) return { remove: () => {} };

    try {
      // NativeEventEmitter kullan (daha güvenli)
      const eventEmitter = new NativeEventEmitter(UsbSerialModule);
      const subscription = eventEmitter.addListener('onSerialError', callback);
      return { remove: () => subscription.remove() };
    } catch (err) {
      console.warn('Error listener kurulamadı:', err);
      return { remove: () => {} };
    }
  }
};

export default UsbSerial;