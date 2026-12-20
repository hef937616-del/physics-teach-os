import os from 'node:os';
import QRCode from 'qrcode';

export function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        let priority = 3;
        if (name === 'en0') priority = 1;
        else if (name.startsWith('en')) priority = 2;
        else if (addr.address.startsWith('192.168.') || addr.address.startsWith('10.')) priority = 2;
        candidates.push({ name, address: addr.address, priority });
      }
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

export function getPrimaryLanIp() {
  const list = getLanAddresses();
  return list.length > 0 ? list[0].address : '127.0.0.1';
}

export async function getMobileAccessInfo(port) {
  const ip = getPrimaryLanIp();
  const allIps = getLanAddresses();
  const desktopUrl = `http://localhost:${port}`;
  const lanUrl = `http://${ip}:${port}`;
  const mobileUrl = `http://${ip}:${port}/m`;
  const qrDataUrl = await QRCode.toDataURL(mobileUrl, {
    width: 260,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' }
  });
  return {
    port,
    primaryIp: ip,
    allIps,
    desktopUrl,
    lanUrl,
    mobileUrl,
    qrDataUrl
  };
}
