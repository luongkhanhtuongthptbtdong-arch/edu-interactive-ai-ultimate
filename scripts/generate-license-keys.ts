/**
 * Sinh cặp khóa Ed25519 dùng ký bản quyền.
 *  - Khóa riêng: secrets/license-signing-private.pem (CHỈ đặt trên máy chủ, không commit, không đóng gói vào EXE).
 *  - Khóa công khai: apps/desktop/resources/license-public-keys.pem (nhúng trong ứng dụng desktop để kiểm tra chữ ký offline).
 * Không ghi đè khóa đã có trừ khi truyền --force (ghi đè sẽ làm mọi lease cũ mất hiệu lực).
 */
import { existsSync, mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateSigningKeyPair } from '../packages/license/src/keys.js';

const root = resolve(import.meta.dirname, '..');
const privPath = resolve(root, process.env.LICENSE_PRIVATE_KEY_OUT ?? 'secrets/license-signing-private.pem');
const pubPath = resolve(root, 'apps/desktop/resources/license-public-keys.pem');
const force = process.argv.includes('--force');

if (existsSync(privPath) && !force) {
  console.log(`Đã có khóa riêng tại ${privPath}. Dùng --force để tạo mới (cảnh báo: lease cũ sẽ không còn hợp lệ).`);
  process.exit(0);
}
const kp = generateSigningKeyPair();
mkdirSync(dirname(privPath), { recursive: true });
writeFileSync(privPath, kp.privateKeyPem, { mode: 0o600 });
mkdirSync(dirname(pubPath), { recursive: true });
// Giữ các khóa công khai cũ để hỗ trợ xoay vòng khóa (rotation).
const prev = existsSync(pubPath) ? readFileSync(pubPath, 'utf8') : '';
if (!prev.includes(kp.publicKeyPem.trim())) appendFileSync(pubPath, kp.publicKeyPem);
console.log(`Khóa riêng: ${privPath}\nKhóa công khai (đã thêm): ${pubPath}\nKey ID: ${kp.keyId}`);
