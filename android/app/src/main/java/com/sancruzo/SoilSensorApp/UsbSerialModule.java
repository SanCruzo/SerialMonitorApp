package com.sancruzo.SerialMonitorApp;

import android.content.Context;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.bridge.LifecycleEventListener;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;

import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * SimpleUsbTerminal yaklaşımıyla USB Serial Module
 * Direct read/write implementasyonu
 */
public class UsbSerialModule extends ReactContextBaseJavaModule implements LifecycleEventListener {
    private static final String TAG = "UsbSerialModule";
    
    // STM32 için optimum timeout değerleri
    private static final int WRITE_WAIT_MILLIS = 2000;
    private static final int READ_WAIT_MILLIS = 800; // Daha yavaş ve güvenli okuma
    
    private ReactApplicationContext reactContext;
    private UsbManager usbManager;
    private UsbSerialPort usbSerialPort;
    private UsbDeviceConnection usbConnection;
    private Map<Integer, UsbSerialDriver> availableDrivers = new HashMap<>();
    private Thread readerThread;
    private volatile boolean readerActive = false;

    public UsbSerialModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
        this.usbManager = (UsbManager) reactContext.getSystemService(Context.USB_SERVICE);
        reactContext.addLifecycleEventListener(this);
        Log.d(TAG, "SimpleUsbTerminal yaklaşımıyla UsbSerialModule oluşturuldu");
    }

    @Override
    public String getName() {
        return "UsbSerialModule";
    }

    @ReactMethod
    public void getDeviceList(Promise promise) {
        try {
            Log.d(TAG, "USB cihazları taranıyor...");
            List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(usbManager);
            WritableArray deviceArray = Arguments.createArray();
            
            availableDrivers.clear();
            
            for (UsbSerialDriver driver : drivers) {
                UsbDevice device = driver.getDevice();
                WritableMap deviceMap = Arguments.createMap();
                
                deviceMap.putInt("deviceId", device.getDeviceId());
                deviceMap.putString("deviceName", device.getDeviceName());
                deviceMap.putString("productName", device.getProductName());
                deviceMap.putString("manufacturerName", device.getManufacturerName());
                deviceMap.putInt("vendorId", device.getVendorId());
                deviceMap.putInt("productId", device.getProductId());
                
                deviceArray.pushMap(deviceMap);
                availableDrivers.put(device.getDeviceId(), driver);
                
                Log.d(TAG, "Cihaz bulundu: " + device.getProductName() + " (ID: " + device.getDeviceId() + ")");
            }
            
            Log.d(TAG, "Toplam " + drivers.size() + " USB cihazı bulundu");
            promise.resolve(deviceArray);
            
        } catch (Exception e) {
            Log.e(TAG, "Cihaz listeleme hatası", e);
            promise.reject("DEVICE_LIST_ERROR", "Cihaz listesi alınamadı: " + e.getMessage());
        }
    }

    @ReactMethod
    public void requestPermission(int deviceId, Promise promise) {
        try {
            UsbSerialDriver driver = availableDrivers.get(deviceId);
            if (driver == null) {
                promise.reject("DEVICE_NOT_FOUND", "Cihaz bulunamadı");
                return;
            }

            UsbDevice device = driver.getDevice();
            boolean hasPermission = usbManager.hasPermission(device);
            
            Log.d(TAG, "Cihaz izin durumu: " + hasPermission);
            promise.resolve(hasPermission);
            
        } catch (Exception e) {
            Log.e(TAG, "İzin kontrolü hatası", e);
            promise.reject("PERMISSION_ERROR", "İzin kontrolü başarısız: " + e.getMessage());
        }
    }

    @ReactMethod
    public void connectDevice(int deviceId, int baudRate, int dataBits, int stopBits, int parity, Promise promise) {
        try {
            Log.d(TAG, "Cihaza bağlanılıyor - ID: " + deviceId + ", BaudRate: " + baudRate);
            
            UsbSerialDriver driver = availableDrivers.get(deviceId);
            if (driver == null) {
                promise.reject("DEVICE_NOT_FOUND", "Cihaz bulunamadı");
                return;
            }

            UsbDevice device = driver.getDevice();
            
            // İzin kontrolü
            if (!usbManager.hasPermission(device)) {
                promise.reject("NO_PERMISSION", "Cihaz için izin yok");
                return;
            }

            // Mevcut bağlantıyı kapat
            disconnect();

            // SimpleUsbTerminal yaklaşımıyla bağlan
            usbConnection = usbManager.openDevice(device);
            if (usbConnection == null) {
                promise.reject("CONNECTION_FAILED", "Cihaz bağlantısı açılamadı");
                return;
            }

            List<UsbSerialPort> ports = driver.getPorts();
            if (ports.isEmpty()) {
                promise.reject("NO_PORTS", "Port bulunamadı");
                return;
            }

            usbSerialPort = ports.get(0); // İlk portu kullan
            usbSerialPort.open(usbConnection);
            
            // Serial parametrelerini ayarla
            usbSerialPort.setParameters(baudRate, dataBits, stopBits, parity);

            // DTR/RTS sinyallerini aktif et (bazı cihazlar için gerekli)
            try {
                usbSerialPort.setDTR(true);
            } catch (Exception ignored) {
                Log.w(TAG, "DTR ayarlanamadı (yoksayılıyor)");
            }
            try {
                usbSerialPort.setRTS(true);
            } catch (Exception ignored) {
                Log.w(TAG, "RTS ayarlanamadı (yoksayılıyor)");
            }

            // Açılışta buffer'ı boşalt (eski veriler kalmasın)
            try {
                byte[] drainBuffer = new byte[4096];
                while (usbSerialPort.read(drainBuffer, 10) > 0) { /* drain */ }
            } catch (Exception ignored) {
                // Boşaltma sırasında hata olabilir, önemli değil
            }

            Log.d(TAG, "✅ Bağlantı başarılı! Port açıldı.");
            Log.d(TAG, "Parametreler: " + baudRate + "," + dataBits + "," + stopBits + "," + parity);
            
            // Arka planda sürekli okuma başlat
            startReaderThread();
            
            promise.resolve(true);

        } catch (Exception e) {
            Log.e(TAG, "Bağlantı hatası", e);
            promise.reject("CONNECTION_ERROR", "Bağlantı başarısız: " + e.getMessage());
        }
    }

    @ReactMethod
    public void disconnect(Promise promise) {
        try {
            disconnect();
            promise.resolve(true);
        } catch (Exception e) {
            Log.e(TAG, "Bağlantı kesme hatası", e);
            promise.reject("DISCONNECT_ERROR", "Bağlantı kesilemedi: " + e.getMessage());
        }
    }

    @ReactMethod
    public void write(String data, Promise promise) {
        try {
            if (usbSerialPort == null) {
                promise.reject("NOT_CONNECTED", "Cihaz bağlı değil");
                return;
            }

            // SimpleUsbTerminal yaklaşımı: direkt write
            byte[] bytes = data.getBytes();
            usbSerialPort.write(bytes, WRITE_WAIT_MILLIS);
            
            Log.d(TAG, "📤 " + bytes.length + " byte yazıldı: " + data);
            promise.resolve(true);

        } catch (Exception e) {
            Log.e(TAG, "Yazma hatası", e);
            promise.reject("WRITE_ERROR", "Veri yazılamadı: " + e.getMessage());
        }
    }

    @ReactMethod
    public void read(Promise promise) {
        try {
            if (usbSerialPort == null) {
                promise.reject("NOT_CONNECTED", "Cihaz bağlı değil");
                return;
            }

            // SimpleUsbTerminal yaklaşımı: direkt read
            byte[] buffer = new byte[1024]; // SimpleUsbTerminal: 1KB buffer
            int bytesRead = usbSerialPort.read(buffer, READ_WAIT_MILLIS);
            
            if (bytesRead > 0) {
                String data = new String(buffer, 0, bytesRead);
                Log.d(TAG, "📡 " + bytesRead + " byte okundu: " + data);
                promise.resolve(data);
            } else {
                // Timeout veya veri yok
                Log.d(TAG, "📡 Read timeout - veri yok");
                promise.resolve("");
            }

        } catch (Exception e) {
            Log.e(TAG, "Okuma hatası", e);
            promise.reject("READ_ERROR", "Veri okunamadı: " + e.getMessage());
        }
    }

    // Event Emitter için gerekli metodlar (SimpleUsbTerminal'da yok ama React Native için gerekli)
    @ReactMethod
    public void addListener(String eventName) {
        // React Native Event Emitter için placeholder
        Log.d(TAG, "Event listener eklendi: " + eventName);
    }

    @ReactMethod
    public void removeListeners(Integer count) {
        // React Native Event Emitter için placeholder
        Log.d(TAG, "Event listener kaldırıldı: " + count);
    }

    // LifecycleEventListener metodları
    @Override
    public void onHostResume() {
        Log.d(TAG, "Host resumed");
    }

    @Override
    public void onHostPause() {
        Log.d(TAG, "Host paused");
    }

    @Override
    public void onHostDestroy() {
        Log.d(TAG, "Host destroyed - bağlantılar kapatılıyor");
        disconnect();
    }

    private void startReaderThread() {
        stopReaderThread();
        if (usbSerialPort == null) return;
        readerActive = true;
        readerThread = new Thread(new Runnable() {
            @Override
            public void run() {
                byte[] buffer = new byte[16384];
                ByteArrayOutputStream pending = new ByteArrayOutputStream(8192);
                // UTF-8 çok baytlı karakterlerin paket sınırında bölünmesini önlemek için taşıma tamponu
                byte[] carry = new byte[4];
                int carryLen = 0;
                long lastDataMs = 0;
                final long IDLE_FLUSH_MS = 1500; // newline gelmezse bekleme süresi (rapor bitişi)
                StringBuilder reportBuilder = new StringBuilder(8192);
                boolean inReport = false;
                while (readerActive && usbSerialPort != null) {
                    try {
                        int len = usbSerialPort.read(buffer, READ_WAIT_MILLIS);
                        if (len > 0) {
                            // Önce önceki okumanın sonundaki eksik UTF-8 karakteri ile birleştir
                            byte[] combined;
                            int combinedLen;
                            if (carryLen > 0) {
                                combined = new byte[carryLen + len];
                                System.arraycopy(carry, 0, combined, 0, carryLen);
                                System.arraycopy(buffer, 0, combined, carryLen, len);
                                combinedLen = carryLen + len;
                                carryLen = 0;
                            } else {
                                combined = buffer;
                                combinedLen = len;
                            }

                            // Klasik terminal: tek döngüde mevcut tüm veriyi topla (drain) ve tek chunk yayınla
                            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(32768, combinedLen + 1024));
                            if (carryLen > 0) {
                                out.write(carry, 0, carryLen);
                                carryLen = 0;
                            }
                            out.write(combined, 0, combinedLen);
                            while (true) {
                                int more = usbSerialPort.read(buffer, 20);
                                if (more > 0) {
                                    out.write(buffer, 0, more);
                                    if (out.size() >= 65536) break;
                                } else {
                                    break;
                                }
                            }
                            byte[] bytes = out.toByteArray();
                            // Sonundaki eksik UTF-8 lead'ini taşı (bir sonraki okuma ile tamamlanır)
                            int inspect = bytes.length - 1;
                            int cont = 0;
                            int maxInspect = Math.max(0, bytes.length - 4);
                            while (inspect >= maxInspect && (bytes[inspect] & 0xC0) == 0x80) {
                                cont++;
                                inspect--;
                            }
                            if (inspect >= 0) {
                                byte b = bytes[inspect];
                                int need = 0;
                                if ((b & 0xE0) == 0xC0) need = 1;
                                else if ((b & 0xF0) == 0xE0) need = 2;
                                else if ((b & 0xF8) == 0xF0) need = 3;
                                if (cont > 0 && cont < need) {
                                    int present = 1 + cont;
                                    if (present <= 4 && bytes.length >= present) {
                                        carryLen = present;
                                        System.arraycopy(bytes, bytes.length - present, carry, 0, present);
                                        byte[] trimmed = new byte[bytes.length - present];
                                        System.arraycopy(bytes, 0, trimmed, 0, trimmed.length);
                                        bytes = trimmed;
                                    }
                                }
                            }
                            if (bytes.length > 0) {
                                String chunk = new String(bytes, StandardCharsets.UTF_8);
                                WritableMap map = Arguments.createMap();
                                map.putString("data", chunk);
                                emitToJS("onSerialData", map);
                            }
                            continue;
                        } else {
                            // Idle: flush pending if newline gelmediyse ve uzun zamandır veri yoksa
                            if (pending.size() > 0) {
                                long now = System.currentTimeMillis();
                                if (lastDataMs > 0 && now - lastDataMs >= IDLE_FLUSH_MS) {
                                    String chunk = new String(pending.toByteArray(), StandardCharsets.UTF_8);
                                    pending.reset();
                                    WritableMap map = Arguments.createMap();
                                    map.putString("data", chunk);
                                    emitToJS("onSerialData", map);
                                }
                            }
                        }
                    } catch (Exception e) {
                        if (readerActive) {
                            Log.e(TAG, "Reader thread error", e);
                            WritableMap map = Arguments.createMap();
                            map.putString("message", e.getMessage());
                            emitToJS("onSerialError", map);
                        }
                        break;
                    }
                }
                Log.d(TAG, "Reader thread finished");
            }
        }, "UsbSerialReader");
        readerThread.start();
        Log.d(TAG, "Reader thread started");
    }

    private void stopReaderThread() {
        readerActive = false;
        if (readerThread != null) {
            try {
                readerThread.interrupt();
            } catch (Exception ignored) {}
            readerThread = null;
            Log.d(TAG, "Reader thread stopped");
        }
    }

    private void emitToJS(String eventName, WritableMap params) {
        try {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                .emit(eventName, params);
        } catch (Exception e) {
            Log.e(TAG, "emitToJS failed", e);
        }
    }

    private void disconnect() {
        Log.d(TAG, "Bağlantı kesiliyor...");
        
        // Reader thread'i kapat
        stopReaderThread();

        if (usbSerialPort != null) {
            try {
                usbSerialPort.close();
                Log.d(TAG, "Serial port kapatıldı");
            } catch (IOException e) {
                Log.e(TAG, "Port kapatma hatası", e);
            }
            usbSerialPort = null;
        }
        
        if (usbConnection != null) {
            usbConnection.close();
            usbConnection = null;
            Log.d(TAG, "USB bağlantısı kapatıldı");
        }
    }
}
