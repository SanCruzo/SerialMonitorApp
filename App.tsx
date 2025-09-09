import { useEffect, useRef, useState } from 'react';
import {
    Alert,
    AppRegistry,
    Platform,
    SafeAreaView,
    ScrollView,
    StatusBar,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import UsbSerial from './UsbSerial';
import { styles } from './styles';

// Types
interface UsbDevice {
  deviceId: number;
  deviceName?: string;
  productName?: string;
  manufacturerName?: string;
  vendorId: number;
  productId: number;
}

interface LogEntry { id: string; time: string; text: string }

export default function App() {
  const [devices, setDevices] = useState<UsbDevice[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);

  const [baudRate, setBaudRate] = useState('115200');
  const [dataBits, setDataBits] = useState<7 | 8>(8);
  const [parity, setParity] = useState<'none' | 'even' | 'odd'>('none');
  const [stopBits, setStopBits] = useState<1 | 2>(1);

  const [message, setMessage] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const subscriptionRef = useRef<{ remove: () => void } | null>(null);

  const addLog = (text: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev, { id: Math.random().toString(), time, text }]);
  };

  const clearLogs = () => setLogs([]);

  const listDevices = async () => {
    if (Platform.OS !== 'android') {
      Alert.alert('Uyarı', 'Bu özellik yalnızca Android cihazlarda çalışır.');
      return;
    }
    try {
      setLoading(true);
      const deviceList = await UsbSerial.getDeviceList();
      const mapped: UsbDevice[] = deviceList.map((d: any) => ({
        deviceId: d.deviceId || d.id,
        deviceName: d.deviceName || d.name || `Cihaz ${d.deviceId || d.id}`,
        productName: d.productName,
        manufacturerName: d.manufacturerName,
        vendorId: d.vendorId,
        productId: d.productId,
      }));
      setDevices(mapped);
      addLog(mapped.length === 0 ? 'Bağlı USB cihazı bulunamadı.' : `${mapped.length} cihaz bulundu.`);
    } catch (e) {
      console.error(e);
      addLog('USB cihazları listelenirken hata.');
    } finally {
      setLoading(false);
    }
  };

  const connectToDevice = async (device: UsbDevice) => {
    if (!device) return;
    try {
      setLoading(true);
      addLog(`${device.deviceName || device.deviceId} cihazına bağlanılıyor...`);
      await UsbSerial.requestPermission(device.deviceId);
      const parityValue = parity === 'none' ? 0 : parity === 'odd' ? 1 : 2; // 0=None,1=Odd,2=Even
      await UsbSerial.connectDevice(device.deviceId, {
        baudRate: parseInt(baudRate, 10),
        dataBits,
        stopBits,
        parity: parityValue,
      });
      setConnected(true);
      try {
        const sub = UsbSerial.addDataListener((event: any) => {
          const text = event && event.data ? String(event.data) : '';
          if (!text) return;
          addLog(`<< ${text}`);
        });
        subscriptionRef.current = sub;
      } catch (e) {
        console.warn('Dinleyici kurulamadı:', e);
      }
      addLog(`Bağlandı. Baud: ${baudRate}, DataBits: ${dataBits}, StopBits: ${stopBits}, Parite: ${parity}`);
    } catch (error: any) {
      console.error('Bağlantı hatası:', error);
      addLog(`Bağlantı hatası: ${error.message || JSON.stringify(error)}`);
    } finally {
      setLoading(false);
    }
  };

  const disconnect = async () => {
    try {
      if (subscriptionRef.current) {
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
      await UsbSerial.disconnect();
      setConnected(false);
      addLog('Bağlantı kesildi.');
    } catch (error: any) {
      console.error('Bağlantı kesme hatası:', error);
      addLog(`Bağlantı kesme hatası: ${error.message || JSON.stringify(error)}`);
    }
  };

  const sendMessage = async () => {
    if (!connected || !message.trim()) return;
    try {
      await UsbSerial.write(message);
      addLog(`>> ${message}`);
      setMessage('');
    } catch (error: any) {
      console.error('Gönderme hatası:', error);
      addLog(`Gönderme hatası: ${error.message || JSON.stringify(error)}`);
    }
  };

  useEffect(() => {
    if (Platform.OS === 'android') listDevices();
    return () => {
      try {
        if (subscriptionRef.current) subscriptionRef.current.remove();
        UsbSerial.disconnect();
      } catch {}
    };
  }, []);

  if (Platform.OS !== 'android') {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>Serial Monitor</Text>
        <Text style={styles.warning}>Bu uygulama yalnızca Android cihazlarda çalışır.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#f5f5f5" />

      <View style={styles.header}>
        <Text style={styles.title}>Serial Monitor</Text>
        {!connected && (
          <TouchableOpacity
            style={[styles.connectButton, loading && styles.disabledButton]}
            onPress={listDevices}
            disabled={loading}
          >
            <Text style={styles.connectButtonText}>{loading ? '⏳' : 'Yenile'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {!connected && (
        <View style={styles.connectionPanel}>
          <View style={styles.settingsRow}>
            <Text style={styles.label}>Baudrate</Text>
            <TextInput
              style={styles.baudRateInput}
              value={baudRate}
              onChangeText={setBaudRate}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.settingsRow}>
            <Text style={styles.label}>Data bits</Text>
            <View style={styles.optionsRow}>
              <TouchableOpacity style={[styles.optionButton, dataBits === 7 && styles.optionButtonActive]} onPress={() => setDataBits(7)}>
                <Text style={[styles.optionText, dataBits === 7 && styles.optionTextActive]}>7</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionButton, dataBits === 8 && styles.optionButtonActive]} onPress={() => setDataBits(8)}>
                <Text style={[styles.optionText, dataBits === 8 && styles.optionTextActive]}>8</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.settingsRow}>
            <Text style={styles.label}>Parity</Text>
            <View style={styles.optionsRow}>
              <TouchableOpacity style={[styles.optionButton, parity === 'none' && styles.optionButtonActive]} onPress={() => setParity('none')}>
                <Text style={[styles.optionText, parity === 'none' && styles.optionTextActive]}>None</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionButton, parity === 'even' && styles.optionButtonActive]} onPress={() => setParity('even')}>
                <Text style={[styles.optionText, parity === 'even' && styles.optionTextActive]}>Even</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionButton, parity === 'odd' && styles.optionButtonActive]} onPress={() => setParity('odd')}>
                <Text style={[styles.optionText, parity === 'odd' && styles.optionTextActive]}>Odd</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.settingsRow}>
            <Text style={styles.label}>Stop bits</Text>
            <View style={styles.optionsRow}>
              <TouchableOpacity style={[styles.optionButton, stopBits === 1 && styles.optionButtonActive]} onPress={() => setStopBits(1)}>
                <Text style={[styles.optionText, stopBits === 1 && styles.optionTextActive]}>1</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionButton, stopBits === 2 && styles.optionButtonActive]} onPress={() => setStopBits(2)}>
                <Text style={[styles.optionText, stopBits === 2 && styles.optionTextActive]}>2</Text>
              </TouchableOpacity>
            </View>
          </View>

          {devices.length > 0 && (
            <View style={styles.deviceListContainer}>
              <Text style={styles.sectionTitle}>USB Cihazları</Text>
              <ScrollView style={styles.deviceList}>
                {devices.map((device) => (
                  <TouchableOpacity
                    key={device.deviceId}
                    style={styles.deviceItem}
                    onPress={() => connectToDevice(device)}
                    disabled={loading}
                  >
                    <Text style={styles.deviceName}>{device.productName || device.deviceName || `Cihaz ${device.deviceId}`}</Text>
                    <Text style={styles.deviceInfo}>VID: {device.vendorId}, PID: {device.productId}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      )}

      {connected && (
        <View style={styles.monitorContainer}>
          <View style={styles.logHeader}>
            <Text style={styles.sectionTitle}>Log</Text>
            <TouchableOpacity onPress={clearLogs}>
              <Text style={styles.clearButton}>Temizle</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.logView}>
            {logs.map((l) => (
              <View key={l.id} style={styles.logItem}>
                <Text style={styles.logTime}>{l.time}</Text>
                <Text style={styles.logText}>{l.text}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {connected && (
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={message}
            onChangeText={setMessage}
            placeholder="Mesaj gönder..."
            placeholderTextColor="#999"
          />
          <TouchableOpacity style={styles.sendButton} onPress={sendMessage}>
            <Text style={styles.buttonText}>Gönder</Text>
          </TouchableOpacity>
        </View>
      )}

      {connected && (
        <TouchableOpacity style={styles.disconnectButton} onPress={disconnect} disabled={loading}>
          <Text style={styles.disconnectButtonText}>Bağlantıyı Kes</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

AppRegistry.registerComponent('main', () => App);
