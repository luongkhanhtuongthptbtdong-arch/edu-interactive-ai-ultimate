import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Ảnh QR (data URL) của một địa chỉ; null khi chưa có địa chỉ. */
export function useQr(url: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setSrc(null);
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#0b1f3aff', light: '#ffffffff' } }).then((d) => alive && setSrc(d), () => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [url]);
  return src;
}
