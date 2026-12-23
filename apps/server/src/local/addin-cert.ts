import { createHash, webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';

type KeyPair = { privateKey: webcrypto.CryptoKey; publicKey: webcrypto.CryptoKey };
x509.cryptoProvider.set(webcrypto as unknown as Parameters<typeof x509.cryptoProvider.set>[0]);

export interface LocalhostCert {
  /** Chứng chỉ máy chủ localhost + chứng chỉ CA (chuỗi gửi cho trình duyệt). */
  certPem: string;
  keyPem: string;
  /** Chứng chỉ CA riêng của máy này — thứ được thêm vào kho tin cậy của Windows. */
  caPem: string;
  /** SHA-1 (chữ hoa) của chứng chỉ CA — mã Windows dùng để tìm trong kho Cert:\CurrentUser\Root. */
  thumbprint: string;
  notAfter: Date;
}

const ALG = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', publicExponent: new Uint8Array([1, 0, 1]), modulusLength: 2048 } as const;
type GenKeys = Parameters<typeof x509.X509CertificateGenerator.createSelfSigned>[0]['keys'];
const serial = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('hex').replace(/^[89a-f]/, '1');
const pem = (der: ArrayBuffer, label: string) =>
  `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').replace(/.{64}/g, '$&\n').trimEnd()}\n-----END ${label}-----\n`;
const thumb = (c: x509.X509Certificate) => createHash('sha1').update(Buffer.from(c.rawData)).digest('hex').toUpperCase();

/**
 * Chứng chỉ HTTPS cho localhost / 127.0.0.1 / ::1, để PowerPoint trên chính máy này nạp task pane qua HTTPS
 * (cùng cách công cụ office-addin-dev-certs của Microsoft làm: một CA riêng ký chứng chỉ localhost).
 * An toàn: CA chỉ được phép ký tên miền localhost (Name Constraints) và KHÓA RIÊNG CỦA CA BỊ HỦY ngay sau khi
 * ký chứng chỉ localhost — không ai (kể cả ứng dụng) dùng CA này ký thêm được chứng chỉ nào khác.
 */
export async function createLocalhostCert(days = 825): Promise<LocalhostCert> {
  const notBefore = new Date(Date.now() - 24 * 3600_000);
  const notAfter = new Date(Date.now() + days * 24 * 3600_000);
  const caKeys = (await webcrypto.subtle.generateKey(ALG, false, ['sign', 'verify'])) as unknown as KeyPair;
  const ca = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(),
    name: `CN=EDU INTERACTIVE localhost CA (chi may nay) ${serial().slice(0, 8)}, O=EDU INTERACTIVE`,
    notBefore,
    notAfter,
    keys: caKeys as unknown as GenKeys,
    signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      await x509.SubjectKeyIdentifierExtension.create(caKeys.publicKey as unknown as GenKeys['publicKey']),
      new x509.Extension('2.5.29.30', true, nameConstraintsDer()),
    ],
  });
  const keys = (await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify'])) as unknown as KeyPair;
  const leaf = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: 'CN=localhost, O=EDU INTERACTIVE',
    issuer: ca.subject,
    notBefore,
    notAfter,
    publicKey: keys.publicKey as unknown as GenKeys['publicKey'],
    signingKey: caKeys.privateKey as unknown as GenKeys['privateKey'],
    signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature | x509.KeyUsageFlags.keyEncipherment, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth], false),
      new x509.SubjectAlternativeNameExtension([
        { type: 'dns', value: 'localhost' },
        { type: 'ip', value: '127.0.0.1' },
        { type: 'ip', value: '::1' },
      ]),
      await x509.AuthorityKeyIdentifierExtension.create(ca, false),
    ],
  });
  // caKeys.privateKey không xuất được (extractable=false) và bị bỏ khi hàm kết thúc.
  const pkcs8 = await webcrypto.subtle.exportKey('pkcs8', keys.privateKey);
  return {
    certPem: leaf.toString('pem') + '\n' + ca.toString('pem') + '\n',
    keyPem: pem(pkcs8, 'PRIVATE KEY'),
    caPem: ca.toString('pem') + '\n',
    thumbprint: thumb(ca),
    notAfter,
  };
}

/**
 * NameConstraints (RFC 5280 §4.2.1.10): permittedSubtrees = dNSName "localhost" — CA không ký được tên miền nào khác.
 * (Không thêm ràng buộc iPAddress: BoringSSL của Chromium/WebView2 từ chối loại ràng buộc này.)
 * Mã hóa DER thủ công (thư viện không có lớp sẵn cho phần mở rộng này).
 */
function nameConstraintsDer(): ArrayBuffer {
  const tlv = (tag: number, body: Buffer) => {
    const len = body.length < 128 ? Buffer.from([body.length]) : Buffer.from([0x81, body.length]);
    return Buffer.concat([Buffer.from([tag]), len, body]);
  };
  const subtree = (gn: Buffer) => tlv(0x30, gn); // GeneralSubtree ::= SEQUENCE { base GeneralName }
  const dns = tlv(0x82, Buffer.from('localhost', 'ascii'));
  const permitted = tlv(0xa0, subtree(dns));
  const der = tlv(0x30, permitted);
  return der.buffer.slice(der.byteOffset, der.byteOffset + der.length) as ArrayBuffer;
}

/** Đọc thông tin chứng chỉ đã lưu (null nếu hỏng). */
export function certInfo(certPem: string): { thumbprint: string; notAfter: Date; caPem: string } | null {
  try {
    // Chuỗi PEM: chứng chỉ cuối cùng là CA (thứ được Windows tin cậy); hạn dùng lấy theo chứng chỉ localhost.
    const all = certPem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
    const leaf = new x509.X509Certificate(all[0]!);
    const ca = new x509.X509Certificate(all[all.length - 1]!);
    return { thumbprint: thumb(ca), notAfter: leaf.notAfter, caPem: ca.toString('pem') + '\n' };
  } catch {
    return null;
  }
}
